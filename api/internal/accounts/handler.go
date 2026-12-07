package accounts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/url"
	"reflect"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
)

type Options struct {
	SupabaseURL    string
	PublishableKey string
	AllowedOrigins []string
	HTTPClient     *http.Client
}
type handler struct {
	base, key  string
	origins    map[string]bool
	client     *http.Client
	auth       *verifier
	configured bool
}

// NewHandler leaves guest endpoints independent of account configuration.
func NewHandler(o Options) http.Handler {
	client := o.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	}
	base := strings.TrimRight(strings.TrimSpace(o.SupabaseURL), "/")
	u, e := url.Parse(base)
	configured := e == nil && u.Host != "" && u.User == nil && u.RawQuery == "" && u.Fragment == "" && u.Path == "" && (u.Scheme == "https" || (u.Scheme == "http" && (u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1"))) && strings.TrimSpace(o.PublishableKey) != ""
	h := &handler{base: base, key: o.PublishableKey, client: client, configured: configured, origins: map[string]bool{}}
	for _, s := range o.AllowedOrigins {
		if s != "" && s != "*" {
			h.origins[s] = true
		}
	}
	h.auth = &verifier{issuer: base + "/auth/v1", client: client, now: time.Now}
	return h
}
func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Add("Vary", "Origin")
	if origin := r.Header.Get("Origin"); origin != "" {
		if !h.origins[origin] {
			fail(w, 403, "Origin not allowed.")
			return
		}
		w.Header().Set("Access-Control-Allow-Origin", origin)
	}
	methods := ""
	id := ""
	socialMethods, socialID, isSocial := socialRoute(r.URL.Path)
	switch {
	case r.URL.Path == "/me":
		methods = "GET, PATCH, OPTIONS"
	case r.URL.Path == "/me/personalization":
		methods = "DELETE, OPTIONS"
	case r.URL.Path == "/saved-plans":
		methods = "GET, POST, OPTIONS"
	case r.URL.Path == "/groups":
		methods = "GET, POST, OPTIONS"
	case r.URL.Path == "/groups/join":
		methods = "POST, OPTIONS"
	case strings.HasPrefix(r.URL.Path, "/groups/"):
		parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/groups/"), "/")
		if validUUID(parts[0]) {
			id = parts[0]
			if len(parts) == 1 {
				methods = "GET, PUT, DELETE, OPTIONS"
			}
			if len(parts) == 2 && oneOf(parts[1], "invite", "leave") {
				methods = "POST, OPTIONS"
			}
		}
	case strings.HasPrefix(r.URL.Path, "/saved-plans/"):
		id = strings.TrimPrefix(r.URL.Path, "/saved-plans/")
		if validUUID(id) {
			methods = "GET, PUT, DELETE, OPTIONS"
		}
	case isSocial:
		methods, id = socialMethods, socialID
	}
	if methods == "" {
		fail(w, 404, "Endpoint not found.")
		return
	}
	if r.Method == http.MethodOptions {
		requested := r.Header.Get("Access-Control-Request-Method")
		if requested != "" && !allowedMethod(methods, requested) {
			w.Header().Set("Allow", methods)
			fail(w, 405, "Requested method is not allowed.")
			return
		}
		for _, header := range strings.Split(r.Header.Get("Access-Control-Request-Headers"), ",") {
			if s := strings.ToLower(strings.TrimSpace(header)); s != "" && s != "authorization" && s != "content-type" {
				fail(w, 403, "Requested header is not allowed.")
				return
			}
		}
		w.Header().Set("Access-Control-Allow-Methods", methods)
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		w.WriteHeader(204)
		return
	}
	if !allowedMethod(methods, r.Method) {
		w.Header().Set("Allow", methods)
		fail(w, 405, "Method not allowed.")
		return
	}
	if !h.configured {
		fail(w, 503, "Account storage is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.")
		return
	}
	fields := strings.Fields(r.Header.Get("Authorization"))
	if len(fields) != 2 || !strings.EqualFold(fields[0], "Bearer") {
		unauthorized(w)
		return
	}
	token := fields[1]
	uid, e := h.auth.verify(r.Context(), token)
	if errors.Is(e, errKeys) {
		fail(w, 503, "Authentication is temporarily unavailable. Try again.")
		return
	}
	if e != nil {
		unauthorized(w)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	if r.URL.Path == "/me" || r.URL.Path == "/me/personalization" {
		h.me(w, r, token, uid)
		return
	}
	if r.URL.Path == "/groups" || strings.HasPrefix(r.URL.Path, "/groups/") {
		h.groups(w, r, token, uid, id)
		return
	}
	if isSocial {
		h.social(w, r, token, uid, id)
		return
	}
	h.plans(w, r, token, uid, id)
}
func allowedMethod(methods, method string) bool {
	for _, s := range strings.Split(methods, ", ") {
		if s == method {
			return true
		}
	}
	return false
}
func unauthorized(w http.ResponseWriter) {
	w.Header().Set("WWW-Authenticate", "Bearer")
	fail(w, 401, "Sign in again to use account storage.")
}
func write(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func fail(w http.ResponseWriter, status int, msg string) {
	write(w, status, map[string]string{"error": msg})
}
func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	typ, _, e := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if e != nil || typ != "application/json" {
		fail(w, 415, "Send an application/json request.")
		return false
	}
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 256<<10))
	d.DisallowUnknownFields()
	e = d.Decode(v)
	if e == nil {
		e = d.Decode(new(any))
		if e == io.EOF {
			return true
		}
	}
	var max *http.MaxBytesError
	if errors.As(e, &max) {
		fail(w, 413, "Request body is too large.")
	} else {
		fail(w, 400, "Send one valid JSON object with supported fields.")
	}
	return false
}

// rest always forwards the original, verified user JWT. RLS is the final owner
// boundary even if a future API query accidentally omits an ownership filter.
func (h *handler) rest(ctx context.Context, token, method, path string, query url.Values, body any, prefer string, out any) error {
	var b io.Reader
	if body != nil {
		data, e := json.Marshal(body)
		if e != nil {
			return e
		}
		b = bytes.NewReader(data)
	}
	endpoint := h.base + "/rest/v1/" + path
	if len(query) > 0 {
		endpoint += "?" + query.Encode()
	}
	req, e := http.NewRequestWithContext(ctx, method, endpoint, b)
	if e != nil {
		return e
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("apikey", h.key)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Prefer", prefer)
	resp, e := h.client.Do(req)
	if e != nil {
		return e
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		var problem struct {
			Code string `json:"code"`
		}
		_ = json.NewDecoder(io.LimitReader(resp.Body, 8192)).Decode(&problem)
		if strings.HasPrefix(path, "rpc/group_") {
			switch problem.Code {
			case "PT400":
				return errGroupInvalid
			case "PT403":
				return errGroupForbidden
			case "PT404":
				return errGroupMissing
			case "PT410":
				return errGroupProfile
			case "PT409":
				return errConflict
			}
		}
		if resp.StatusCode == 409 {
			return errConflict
		}
		switch problem.Code {
		case "PGRST202", "PGRST204", "PGRST205", "42P01", "42703":
			return errStorageSchema
		}
		return errors.New("account data API unavailable")
	}
	if out != nil {
		return json.NewDecoder(io.LimitReader(resp.Body, 8<<20)).Decode(out)
	}
	return nil
}

var errConflict = errors.New("revision conflict")
var errStorageSchema = errors.New("storage schema is missing or stale")

const profileColumns = "user_id,display_name,preferences,personalization_enabled,learning_reset_at,revision,updated_at"
const planColumns = "id,schema_version,session,revision,created_at,updated_at"

func storageFail(w http.ResponseWriter, e error) {
	if errors.Is(e, errConflict) {
		fail(w, 409, "This record changed. Reload before saving again.")
	} else if errors.Is(e, errStorageSchema) {
		fail(w, 503, "Account storage needs a Supabase database update. Your changes have not been saved.")
	} else {
		fail(w, 503, "Account storage is temporarily unavailable. Your changes have not been confirmed saved.")
	}
}
func (h *handler) profile(ctx context.Context, token, uid string) (Profile, error) {
	q := url.Values{"user_id": {"eq." + uid}, "select": {profileColumns}}
	var rows []Profile
	e := h.rest(ctx, token, "GET", "profiles", q, nil, "", &rows)
	if e != nil {
		return Profile{}, e
	}
	if len(rows) > 0 {
		return rows[0], nil
	}
	e = h.rest(ctx, token, "POST", "profiles", url.Values{"on_conflict": {"user_id"}, "select": {profileColumns}}, map[string]string{"user_id": uid}, "resolution=ignore-duplicates,return=representation", &rows)
	if e != nil {
		return Profile{}, e
	}
	if len(rows) > 0 {
		return rows[0], nil
	}
	e = h.rest(ctx, token, "GET", "profiles", q, nil, "", &rows)
	if e != nil {
		return Profile{}, e
	}
	if len(rows) != 1 {
		return Profile{}, errors.New("profile creation unavailable")
	}
	return rows[0], nil
}
func (h *handler) me(w http.ResponseWriter, r *http.Request, token, uid string) {
	p, e := h.profile(r.Context(), token, uid)
	if e != nil {
		storageFail(w, e)
		return
	}
	if r.Method == http.MethodPatch {
		var input struct {
			ExpectedRevision       int64        `json:"expected_revision"`
			DisplayName            *string      `json:"display_name"`
			Preferences            *Preferences `json:"preferences"`
			PersonalizationEnabled *bool        `json:"personalization_enabled"`
		}
		if !decode(w, r, &input) {
			return
		}
		if input.ExpectedRevision < 1 || (input.DisplayName != nil && !validText(*input.DisplayName, 0, 80)) || (input.Preferences != nil && !input.Preferences.valid()) {
			fail(w, 400, "Supply a positive expected_revision and valid profile fields.")
			return
		}
		body := map[string]any{}
		if input.DisplayName != nil {
			body["display_name"] = *input.DisplayName
		}
		if input.Preferences != nil {
			body["preferences"] = *input.Preferences
		}
		if input.PersonalizationEnabled != nil {
			body["personalization_enabled"] = *input.PersonalizationEnabled
		}
		if len(body) == 0 {
			fail(w, 400, "Supply at least one profile change.")
			return
		}
		var rows []Profile
		e = h.rest(r.Context(), token, "PATCH", "profiles", url.Values{"user_id": {"eq." + uid}, "revision": {"eq." + strconv.FormatInt(input.ExpectedRevision, 10)}, "select": {profileColumns}}, body, "return=representation", &rows)
		if e != nil {
			storageFail(w, e)
			return
		}
		if len(rows) == 0 {
			storageFail(w, errConflict)
			return
		}
		p = rows[0]
	} else if r.Method == http.MethodDelete {
		var rows []Profile
		e = h.rest(r.Context(), token, "POST", "rpc/reset_personalization", nil, map[string]any{}, "", &rows)
		if e != nil {
			storageFail(w, e)
			return
		}
		if len(rows) != 1 {
			storageFail(w, errors.New("reset unavailable"))
			return
		}
		p = rows[0]
	}
	hints, e := h.personalization(r.Context(), token, p)
	if e != nil {
		storageFail(w, e)
		return
	}
	write(w, 200, Me{Profile: p, Personalization: hints})
}

type feedbackRow struct {
	DayType     string    `json:"day_type"`
	Feedback    Feedback  `json:"feedback"`
	DoneTitles  []string  `json:"done_titles"`
	SubmittedAt time.Time `json:"submitted_at"`
}

func (h *handler) personalization(ctx context.Context, token string, p Profile) (Personalization, error) {
	hints := Personalization{FavoriteTitles: []string{}, AvoidedTitles: []string{}, FeedbackNotes: []string{}}
	if !p.PersonalizationEnabled {
		return hints, nil
	}
	q := url.Values{"user_id": {"eq." + p.UserID}, "select": {"day_type,feedback,done_titles,submitted_at"}, "order": {"submitted_at.desc,plan_id.asc"}, "limit": {"200"}}
	if p.LearningResetAt != nil {
		q.Set("submitted_at", "gt."+p.LearningResetAt.Format(time.RFC3339Nano))
	}
	var rows []feedbackRow
	for offset := 0; ; offset += 200 {
		q.Set("offset", strconv.Itoa(offset))
		var page []feedbackRow
		if e := h.rest(ctx, token, "GET", "plan_feedback", q, nil, "", &page); e != nil {
			return hints, e
		}
		rows = append(rows, page...)
		if len(page) < 200 {
			break
		}
	}
	seenTitles := map[string]bool{}
	seenNotes := map[string]bool{}
	modes := map[string]int{}
	for _, row := range rows {
		if p.LearningResetAt != nil && !row.SubmittedAt.After(*p.LearningResetAt) {
			continue
		}
		f := row.Feedback
		if note := compactFeedbackNote(f.Changes); note != "" {
			key := strings.ToLower(note)
			if !seenNotes[key] && len(hints.FeedbackNotes) < 6 {
				seenNotes[key] = true
				hints.FeedbackNotes = append(hints.FeedbackNotes, note)
			}
		}
		if f.Reuse == nil {
			continue
		}
		hints.FeedbackCount++
		positive := f.Fit >= 4 && *f.Reuse
		negative := f.Fit <= 2 || !*f.Reuse
		if positive && validDay(row.DayType) {
			modes[row.DayType]++
		}
		for _, title := range row.DoneTitles {
			key := strings.ToLower(strings.TrimSpace(title))
			if !validText(title, 1, 120) {
				continue
			}
			if seenTitles[key] || (!positive && !negative) {
				continue
			}
			// Rows arrive newest first; the latest qualifying check-in wins.
			seenTitles[key] = true
			if positive && len(hints.FavoriteTitles) < 20 {
				hints.FavoriteTitles = append(hints.FavoriteTitles, title)
			}
			if negative && len(hints.AvoidedTitles) < 20 {
				hints.AvoidedTitles = append(hints.AvoidedTitles, title)
			}
		}
	}
	names := make([]string, 0, len(modes))
	for mode := range modes {
		names = append(names, mode)
	}
	sort.Slice(names, func(i, j int) bool {
		if modes[names[i]] == modes[names[j]] {
			return names[i] < names[j]
		}
		return modes[names[i]] > modes[names[j]]
	})
	if len(names) > 0 {
		hints.PreferredDayType = &names[0]
	}
	return hints, nil
}

func compactFeedbackNote(value string) string {
	var clean strings.Builder
	for _, r := range value {
		if unicode.IsControl(r) {
			clean.WriteByte(' ')
		} else {
			clean.WriteRune(r)
		}
	}
	note := strings.Join(strings.Fields(clean.String()), " ")
	runes := []rune(note)
	if len(runes) > 240 {
		note = string(runes[:237]) + "..."
	}
	return note
}

func (h *handler) getPlan(ctx context.Context, token, uid, id string) (*SavedPlan, error) {
	var rows []SavedPlan
	e := h.rest(ctx, token, "GET", "saved_plans", url.Values{"user_id": {"eq." + uid}, "id": {"eq." + id}, "select": {planColumns}}, nil, "", &rows)
	if e != nil {
		return nil, e
	}
	if len(rows) == 0 {
		return nil, nil
	}
	return &rows[0], nil
}
func (h *handler) plans(w http.ResponseWriter, r *http.Request, token, uid, id string) {
	if r.Method == "GET" {
		if id != "" {
			p, e := h.getPlan(r.Context(), token, uid, id)
			if e != nil {
				storageFail(w, e)
			} else if p == nil {
				fail(w, 404, "Saved plan not found.")
			} else {
				write(w, 200, p)
			}
			return
		}
		rows := []SavedPlan{}
		for offset := 0; ; offset += 20 {
			var page []SavedPlan
			e := h.rest(r.Context(), token, "GET", "saved_plans", url.Values{"user_id": {"eq." + uid}, "select": {planColumns}, "order": {"updated_at.desc,id.asc"}, "limit": {"20"}, "offset": {strconv.Itoa(offset)}}, nil, "", &page)
			if e != nil {
				storageFail(w, e)
				return
			}
			rows = append(rows, page...)
			if len(page) < 20 {
				break
			}
		}
		write(w, 200, map[string]any{"plans": rows})
		return
	}
	if r.Method == "DELETE" {
		revision, e := strconv.ParseInt(r.URL.Query().Get("revision"), 10, 64)
		if e != nil || revision < 1 {
			fail(w, 400, "Supply the current positive revision.")
			return
		}
		var rows []SavedPlan
		e = h.rest(r.Context(), token, "DELETE", "saved_plans", url.Values{"user_id": {"eq." + uid}, "id": {"eq." + id}, "revision": {"eq." + strconv.FormatInt(revision, 10)}, "select": {planColumns}}, nil, "return=representation", &rows)
		if e != nil {
			storageFail(w, e)
			return
		}
		if len(rows) == 0 {
			h.missingOrConflict(w, r, token, uid, id)
			return
		}
		w.WriteHeader(204)
		return
	}
	var input struct {
		ID               string          `json:"id"`
		ExpectedRevision int64           `json:"expected_revision"`
		SchemaVersion    int             `json:"schema_version"`
		Session          json.RawMessage `json:"session"`
	}
	if !decode(w, r, &input) {
		return
	}
	if r.Method == "POST" {
		id = input.ID
		if !validUUID(id) || input.ExpectedRevision != 0 {
			fail(w, 400, "Supply a valid plan UUID.")
			return
		}
	} else if input.ID != "" && input.ID != id {
		fail(w, 400, "Plan ID does not match the URL.")
		return
	}
	var session Session
	d := json.NewDecoder(bytes.NewReader(input.Session))
	d.DisallowUnknownFields()
	if input.SchemaVersion != 1 || !canonicalSessionJSON(input.Session) || d.Decode(&session) != nil || session.validate(id) != nil {
		fail(w, 400, "Supply schema_version 1 and a valid Session matching the plan ID.")
		return
	}
	body := map[string]any{"schema_version": 1, "session": input.Session}
	var rows []SavedPlan
	if r.Method == "POST" {
		body["id"] = id
		body["user_id"] = uid
		e := h.rest(r.Context(), token, "POST", "saved_plans", url.Values{"on_conflict": {"user_id,id"}, "select": {planColumns}}, body, "resolution=ignore-duplicates,return=representation", &rows)
		if e != nil {
			storageFail(w, e)
			return
		}
		if len(rows) > 0 {
			write(w, 201, rows[0])
			return
		}
		existing, e := h.getPlan(r.Context(), token, uid, id)
		if e != nil {
			storageFail(w, e)
			return
		}
		if existing == nil {
			fail(w, 404, "Saved plan not found.")
			return
		}
		var a, b any
		_ = json.Unmarshal(existing.Session, &a)
		_ = json.Unmarshal(input.Session, &b)
		if existing.SchemaVersion != input.SchemaVersion || !reflect.DeepEqual(a, b) {
			fail(w, 409, "This plan UUID is already saved. Reload it before changing it.")
			return
		}
		write(w, 200, existing)
		return
	}
	if input.ExpectedRevision < 1 {
		fail(w, 400, "Supply the current positive expected_revision.")
		return
	}
	e := h.rest(r.Context(), token, "PATCH", "saved_plans", url.Values{"user_id": {"eq." + uid}, "id": {"eq." + id}, "revision": {"eq." + strconv.FormatInt(input.ExpectedRevision, 10)}, "select": {planColumns}}, body, "return=representation", &rows)
	if e != nil {
		storageFail(w, e)
		return
	}
	if len(rows) == 0 {
		h.missingOrConflict(w, r, token, uid, id)
		return
	}
	write(w, 200, rows[0])
}
func (h *handler) missingOrConflict(w http.ResponseWriter, r *http.Request, token, uid, id string) {
	p, e := h.getPlan(r.Context(), token, uid, id)
	if e != nil {
		storageFail(w, e)
	} else if p == nil {
		fail(w, 404, "Saved plan not found.")
	} else {
		storageFail(w, errConflict)
	}
}
