package plans

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"time"

	"autopilot/api/internal/generator"
)

const (
	maxRequestBytes   = 16 << 10
	maxLockedItems    = 20
	maxPlanActivities = 64
	maxExcluded       = 50
	generationLimit   = 25 * time.Second
)

// Request headers a developer uses to supply their own Claude API key. The key
// is forwarded to Anthropic for that request only and is never stored or logged.
const (
	HeaderClaudeKey    = "X-Claude-Api-Key"
	HeaderClaudeModel  = "X-Claude-Model"
	HeaderClaudeEffort = "X-Claude-Effort"
)

// ClientKeyPolicy decides when per-request Claude keys are accepted.
type ClientKeyPolicy int

const (
	// ClientKeysLocal accepts keys only from loopback browser origins
	// (localhost, 127.0.0.0/8, ::1), which is where the dev panel runs.
	ClientKeysLocal ClientKeyPolicy = iota
	// ClientKeysAlways accepts keys from every allowed origin.
	ClientKeysAlways
	// ClientKeysOff ignores the dev panel entirely.
	ClientKeysOff
)

// ClientAIConfig is a validated per-request Claude configuration.
type ClientAIConfig struct {
	APIKey string
	Model  string
	Effort string
}

// Options configures the generators and browser origins accepted by the API.
// Local is always available as the demo generator. AI is optional.
type Options struct {
	Local          generator.Generator
	AI             generator.Generator
	AllowedOrigins []string
	// ClientKeys controls developer-supplied Claude keys; the zero value
	// accepts them from loopback origins only.
	ClientKeys ClientKeyPolicy
	// ClientAI builds the generator for a developer-supplied key. It defaults
	// to generator.Claude.
	ClientAI func(ClientAIConfig) generator.Generator
}

type handler struct {
	local          generator.Generator
	ai             generator.Generator
	allowedOrigins map[string]struct{}
	timeout        time.Duration
	clientKeys     ClientKeyPolicy
	clientAI       func(ClientAIConfig) generator.Generator
}

type generateRequest struct {
	StartTime        string                    `json:"start_time"`
	EndTime          string                    `json:"end_time"`
	LockedActivities []activity                `json:"locked_activities"`
	ExcludedTitles   []string                  `json:"excluded_titles"`
	PreviousTitles   []string                  `json:"previous_titles"`
	Mode             string                    `json:"mode"`
	DayType          string                    `json:"day_type"`
	Preferences      generator.Preferences     `json:"preferences"`
	Personalization  generator.Personalization `json:"personalization"`
}

type activity struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	StartTime   string `json:"start_time"`
	EndTime     string `json:"end_time"`
}

type generateResponse struct {
	Activities []activity `json:"activities"`
	Source     string     `json:"source"`
}

type healthResponse struct {
	Status       string `json:"status"`
	Source       string `json:"source"`
	AIAvailable  bool   `json:"ai_available"`
	ClientAIKeys bool   `json:"client_ai_keys"`
}

// NewHandler creates the schedule API handler. If Local is nil, the built-in
// catalog generator is used. An AI generator is optional.
func NewHandler(options Options) http.Handler {
	return newHandler(options, generationLimit)
}

func newHandler(options Options, timeout time.Duration) http.Handler {
	local := options.Local
	if local == nil {
		local = generator.Local{}
	}

	origins := make(map[string]struct{}, len(options.AllowedOrigins))
	for _, origin := range options.AllowedOrigins {
		if origin = strings.TrimSpace(origin); origin != "" {
			origins[origin] = struct{}{}
		}
	}
	clientAI := options.ClientAI
	if clientAI == nil {
		clientAI = func(config ClientAIConfig) generator.Generator {
			return generator.Claude{APIKey: config.APIKey, Model: config.Model, Effort: config.Effort}
		}
	}
	return &handler{
		local:          local,
		ai:             options.AI,
		allowedOrigins: origins,
		timeout:        timeout,
		clientKeys:     options.ClientKeys,
		clientAI:       clientAI,
	}
}

func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Add("Vary", "Origin")
	if origin := r.Header.Get("Origin"); origin != "" {
		if _, allowed := h.allowedOrigins[origin]; !allowed {
			writeError(w, http.StatusForbidden, "Origin not allowed.")
			return
		}
		w.Header().Set("Access-Control-Allow-Origin", origin)
	}

	var methods string
	switch r.URL.Path {
	case "/health":
		methods = "GET, OPTIONS"
	case "/plans/generate":
		methods = "POST, OPTIONS"
	default:
		writeError(w, http.StatusNotFound, "Endpoint not found.")
		return
	}

	if r.Method == http.MethodOptions {
		h.preflight(w, r, methods)
		return
	}

	switch r.URL.Path {
	case "/health":
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", methods)
			writeError(w, http.StatusMethodNotAllowed, "Use GET to check API health.")
			return
		}
		h.health(w, r)
	case "/plans/generate":
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", methods)
			writeError(w, http.StatusMethodNotAllowed, "Use POST to generate a plan.")
			return
		}
		h.generate(w, r)
	}
}

func (h *handler) preflight(w http.ResponseWriter, r *http.Request, methods string) {
	requested := r.Header.Get("Access-Control-Request-Method")
	if requested != "" && requested != http.MethodOptions && !methodAllowed(methods, requested) {
		w.Header().Set("Allow", methods)
		writeError(w, http.StatusMethodNotAllowed, "Requested method is not allowed.")
		return
	}
	w.Header().Set("Access-Control-Allow-Methods", methods)
	if r.URL.Path == "/plans/generate" {
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, "+HeaderClaudeKey+", "+HeaderClaudeModel+", "+HeaderClaudeEffort)
	}
	w.WriteHeader(http.StatusNoContent)
}

func methodAllowed(methods, requested string) bool {
	for _, method := range strings.Split(methods, ", ") {
		if method == requested {
			return true
		}
	}
	return false
}

func (h *handler) health(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, healthResponse{
		Status:       "ok",
		Source:       h.defaultSource(),
		AIAvailable:  h.ai != nil,
		ClientAIKeys: h.clientKeysAllowed(r),
	})
}

// clientKeysAllowed reports whether this request may carry its own Claude key.
func (h *handler) clientKeysAllowed(r *http.Request) bool {
	switch h.clientKeys {
	case ClientKeysAlways:
		return true
	case ClientKeysOff:
		return false
	}
	origin, err := url.Parse(r.Header.Get("Origin"))
	if err != nil || origin.Host == "" {
		return false
	}
	host := origin.Hostname()
	if strings.EqualFold(host, "localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

var claudeModelPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9.-]{0,99}$`)

// clientAIConfig reads the developer's Claude settings from request headers.
// ok is false when no key was supplied.
func clientAIConfig(header http.Header) (config ClientAIConfig, ok bool, err error) {
	config.APIKey = strings.TrimSpace(header.Get(HeaderClaudeKey))
	if config.APIKey == "" {
		return config, false, nil
	}
	if len(config.APIKey) < 20 || len(config.APIKey) > 400 || strings.ContainsFunc(config.APIKey, func(r rune) bool { return r <= ' ' || r == 0x7f }) {
		return config, true, errors.New("The Claude API key looks malformed. Paste it again in the dev AI panel.")
	}
	config.Model = strings.TrimSpace(header.Get(HeaderClaudeModel))
	if config.Model == "" {
		config.Model = generator.DefaultClaudeModel
	}
	if !claudeModelPattern.MatchString(config.Model) {
		return config, true, errors.New("The Claude model name is not valid.")
	}
	config.Effort = strings.TrimSpace(header.Get(HeaderClaudeEffort))
	if config.Effort == "" {
		config.Effort = generator.DefaultClaudeEffort
	}
	valid := false
	for _, effort := range generator.ClaudeEfforts {
		valid = valid || config.Effort == effort
	}
	if !valid {
		return config, true, errors.New("Claude effort must be low, medium, high, xhigh, or max.")
	}
	return config, true, nil
}

func (h *handler) generate(w http.ResponseWriter, r *http.Request) {
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "Send an application/json request.")
		return
	}

	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxRequestBytes))
	decoder.DisallowUnknownFields()
	var input generateRequest
	if err := decoder.Decode(&input); err != nil {
		writeDecodeError(w, err)
		return
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		writeDecodeError(w, err)
		return
	}

	start, err := parseMinutes(input.StartTime)
	if err != nil {
		writeError(w, http.StatusBadRequest, "start_time must use 24-hour HH:MM format.")
		return
	}
	end, err := parseMinutes(input.EndTime)
	if err != nil {
		writeError(w, http.StatusBadRequest, "end_time must use 24-hour HH:MM format.")
		return
	}
	duration := end - start
	if duration <= 0 {
		writeError(w, http.StatusBadRequest, "End time must be after start time on the same day.")
		return
	}
	if duration < 30 || duration > 480 {
		writeError(w, http.StatusBadRequest, "Choose a block between 30 minutes and 8 hours.")
		return
	}
	if len(input.LockedActivities) > maxLockedItems || len(input.ExcludedTitles) > maxExcluded || len(input.PreviousTitles) > maxExcluded {
		writeError(w, http.StatusBadRequest, "Too many activities were supplied.")
		return
	}
	if input.Mode != "" && input.Mode != "demo" && input.Mode != "ai" {
		writeError(w, http.StatusBadRequest, "mode must be either demo or ai.")
		return
	}
	choices, err := generator.NormalizeOptions(generator.PlanOptions{DayType: input.DayType, Preferences: input.Preferences, Personalization: input.Personalization})
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	for _, titles := range [][]string{input.ExcludedTitles, input.PreviousTitles} {
		for _, title := range titles {
			if strings.TrimSpace(title) == "" || len([]rune(title)) > 120 {
				writeError(w, http.StatusBadRequest, "Activity titles must contain 1 to 120 characters.")
				return
			}
		}
	}
	locked, err := validateLocked(input.LockedActivities, start, end)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	locked, err = reserveRequired(start, end, locked, input.Preferences.MustDos, input.ExcludedTitles)
	if err != nil {
		writeError(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	// Required activities are already reserved, including matching locked items.
	excluded := append([]string(nil), input.ExcludedTitles...)
	for _, required := range input.Preferences.MustDos {
		excluded = append(excluded, required.Title)
	}

	var selected generator.Generator
	var source string
	clientConfig, hasClientKey, err := clientAIConfig(r.Header)
	switch {
	case hasClientKey && input.Mode != "demo":
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if !h.clientKeysAllowed(r) {
			writeError(w, http.StatusForbidden, "This API only accepts developer Claude keys from local origins. Set ALLOW_CLIENT_AI_KEYS=1 to allow them.")
			return
		}
		selected, source = h.clientAI(clientConfig), "ai"
	default:
		selected, source, err = h.selectGenerator(input.Mode)
		if err != nil {
			writeError(w, http.StatusServiceUnavailable, err.Error())
			return
		}
	}

	ctx, cancel := context.WithTimeout(r.Context(), h.timeout)
	defer cancel()
	activities, err := h.fill(ctx, generator.Configure(selected, choices), start, end, locked, excluded, input.PreviousTitles)
	if err != nil {
		if errors.Is(err, context.DeadlineExceeded) || errors.Is(ctx.Err(), context.DeadlineExceeded) {
			writeError(w, http.StatusGatewayTimeout, "Plan generation timed out. Try again.")
			return
		}
		message := strings.TrimSpace(err.Error())
		if message == "" {
			message = "Could not generate a plan. Try again."
		}
		writeError(w, http.StatusBadGateway, message)
		return
	}
	writeJSON(w, http.StatusOK, generateResponse{Activities: activities, Source: source})
}

func (h *handler) defaultSource() string {
	if h.ai != nil {
		return "ai"
	}
	return "demo"
}

func (h *handler) selectGenerator(mode string) (generator.Generator, string, error) {
	switch mode {
	case "":
		if h.ai != nil {
			return h.ai, "ai", nil
		}
		return h.local, "demo", nil
	case "demo":
		return h.local, "demo", nil
	case "ai":
		if h.ai == nil {
			return nil, "", errors.New("AI generation is not configured on the API server.")
		}
		return h.ai, "ai", nil
	default:
		return nil, "", errors.New("mode must be either demo or ai.")
	}
}

func validateLocked(input []activity, start, end int) ([]activity, error) {
	locked := append([]activity(nil), input...)
	sort.Slice(locked, func(i, j int) bool {
		a, _ := parseMinutes(locked[i].StartTime)
		b, _ := parseMinutes(locked[j].StartTime)
		return a < b
	})
	cursor := start
	for _, item := range locked {
		itemStart, errStart := parseMinutes(item.StartTime)
		itemEnd, errEnd := parseMinutes(item.EndTime)
		if errStart != nil || errEnd != nil || itemStart < cursor || itemEnd <= itemStart || itemEnd > end || strings.TrimSpace(item.Title) == "" || strings.TrimSpace(item.Description) == "" || len([]rune(item.Title)) > generator.MaxTitleCharacters || len([]rune(item.Description)) > generator.MaxDescriptionCharacters {
			return nil, errors.New("Locked activities must have a title and description, fit inside the block, and not overlap.")
		}
		cursor = itemEnd
	}
	return locked, nil
}

func (h *handler) fill(ctx context.Context, g generator.Generator, start, end int, locked []activity, excluded, previous []string) ([]activity, error) {
	result := make([]activity, 0, len(locked)+8)
	gapExcluded := append([]string(nil), excluded...)
	// Locked titles are fixed content too: generated activities must not repeat
	// them in another gap.
	for _, item := range locked {
		gapExcluded = append(gapExcluded, item.Title)
	}
	cursor := start
	for index, item := range locked {
		itemStart, _ := parseMinutes(item.StartTime)
		generated, err := generateGap(ctx, g, itemStart-cursor, cursor, gapExcluded, previous)
		if err != nil {
			return nil, err
		}
		// Reserve capacity for every remaining fixed item, including must-dos.
		// Reject overfull drafts rather than dropping or moving fixed activities.
		if len(result)+len(generated)+len(locked)-index > maxPlanActivities {
			return nil, errors.New("Generated plan exceeds the 64-activity limit. Try again or use fewer locked intervals.")
		}
		result = append(result, generated...)
		for _, generatedItem := range generated {
			gapExcluded = append(gapExcluded, generatedItem.Title)
		}
		result = append(result, item)
		cursor, _ = parseMinutes(item.EndTime)
	}
	generated, err := generateGap(ctx, g, end-cursor, cursor, gapExcluded, previous)
	if err != nil {
		return nil, err
	}
	if len(result)+len(generated) > maxPlanActivities {
		return nil, errors.New("Generated plan exceeds the 64-activity limit. Try again or use fewer locked intervals.")
	}
	result = append(result, generated...)
	return result, nil
}

func generateGap(ctx context.Context, g generator.Generator, minutes, start int, excluded, previous []string) ([]activity, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if minutes == 0 {
		return nil, nil
	}
	drafted, err := generator.GenerateFresh(ctx, g, minutes, excluded, previous)
	if ctxErr := ctx.Err(); ctxErr != nil {
		return nil, ctxErr
	}
	if err != nil {
		return nil, err
	}
	if err := generator.Validate(drafted, minutes); err != nil {
		return nil, err
	}
	result := make([]activity, 0, len(drafted))
	seen := make(map[string]bool, len(excluded)+len(drafted))
	for _, title := range excluded {
		seen[generator.NormalizeTitle(title)] = true
	}
	cursor := start
	for _, item := range drafted {
		key := generator.NormalizeTitle(item.Title)
		if seen[key] {
			return nil, errors.New("Generator returned a vetoed, required, or repeated activity. Try again.")
		}
		seen[key] = true
		next := cursor + item.DurationMinutes
		result = append(result, activity{
			Title:       item.Title,
			Description: item.Description,
			StartTime:   formatMinutes(cursor),
			EndTime:     formatMinutes(next),
		})
		cursor = next
	}
	return result, nil
}

func parseMinutes(value string) (int, error) {
	if len(value) != 5 || value[2] != ':' {
		return 0, errors.New("invalid time")
	}
	for i, r := range value {
		if i != 2 && (r < '0' || r > '9') {
			return 0, errors.New("invalid time")
		}
	}
	parsed, err := time.Parse("15:04", value)
	if err != nil || parsed.Format("15:04") != value {
		return 0, errors.New("invalid time")
	}
	return parsed.Hour()*60 + parsed.Minute(), nil
}

func formatMinutes(minutes int) string {
	return time.Date(2000, time.January, 1, minutes/60, minutes%60, 0, 0, time.UTC).Format("15:04")
}

func writeDecodeError(w http.ResponseWriter, err error) {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		writeError(w, http.StatusRequestEntityTooLarge, "Request body is too large.")
		return
	}
	writeError(w, http.StatusBadRequest, "Send one JSON object with start_time and end_time.")
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
