package generator

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	DefaultClaudeModel   = "claude-haiku-5-5"
	DefaultClaudeEffort  = "high"
	defaultClaudeBaseURL = "https://api.anthropic.com/v1"
	anthropicVersion     = "2023-06-01"
	claudeMaxTokens      = 16000
)

// ClaudeEfforts are the accepted values for the Messages API effort control.
var ClaudeEfforts = []string{"low", "medium", "high", "xhigh", "max"}

// Claude drafts plans with the Anthropic Messages API, using structured JSON
// output and an effort level. APIKey is sent only to Anthropic.
type Claude struct {
	APIKey  string
	Model   string       // defaults to claude-haiku-5-5
	Effort  string       // defaults to high
	BaseURL string       // defaults to https://api.anthropic.com/v1
	Client  *http.Client // defaults to a client with a 25-second timeout
}

// claudePlanSchema is planSchema without the keywords Claude's structured
// output does not support (length and numeric bounds). fitPlan and Validate
// enforce those bounds after the reply arrives.
var claudePlanSchema = stripSchemaBounds(planSchema).(map[string]any)

func stripSchemaBounds(value any) any {
	switch typed := value.(type) {
	case map[string]any:
		out := make(map[string]any, len(typed))
		for key, item := range typed {
			switch key {
			case "maxItems", "maxLength", "minLength", "minimum", "maximum", "multipleOf":
				continue
			}
			out[key] = stripSchemaBounds(item)
		}
		return out
	case []any:
		out := make([]any, len(typed))
		for i, item := range typed {
			out[i] = stripSchemaBounds(item)
		}
		return out
	default:
		return value
	}
}

func (g Claude) Generate(ctx context.Context, minutes int, excluded []string) ([]Activity, error) {
	return g.GenerateWithOptions(ctx, minutes, excluded, PlanOptions{})
}

func (g Claude) GenerateWithOptions(ctx context.Context, minutes int, excluded []string, options PlanOptions) ([]Activity, error) {
	options, optionsErr := NormalizeOptions(options)
	if optionsErr != nil {
		return nil, optionsErr
	}
	if minutes < 1 {
		return nil, errors.New("the free block must be at least one minute")
	}
	if strings.TrimSpace(g.APIKey) == "" {
		return nil, errors.New("a Claude API key is required")
	}
	effort := cmp.Or(g.Effort, DefaultClaudeEffort)
	if !oneOf(effort, ClaudeEfforts...) {
		return nil, errors.New("Claude effort must be low, medium, high, xhigh, or max")
	}
	client := g.Client
	if client == nil {
		client = &http.Client{Timeout: 25 * time.Second}
	}
	body, err := json.Marshal(map[string]any{
		"model":      cmp.Or(g.Model, DefaultClaudeModel),
		"max_tokens": claudeMaxTokens,
		"system":     buildInstructionsFor(options),
		"messages": []any{
			map[string]any{"role": "user", "content": buildInputWithOptions(minutes, excluded, options)},
		},
		"output_config": map[string]any{
			"effort": effort,
			"format": map[string]any{"type": "json_schema", "schema": claudePlanSchema},
		},
	})
	if err != nil {
		return nil, err
	}
	url := strings.TrimRight(cmp.Or(g.BaseURL, defaultClaudeBaseURL), "/") + "/messages"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("x-api-key", g.APIKey)
	req.Header.Set("anthropic-version", anthropicVersion)
	req.Header.Set("Content-Type", "application/json")
	resp, err := client.Do(req)
	if err != nil {
		return nil, claudeRequestError(err)
	}
	defer resp.Body.Close()
	payload, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, claudeRequestError(err)
	}
	if resp.StatusCode != http.StatusOK {
		return nil, claudeStatusError(resp.StatusCode, payload)
	}
	drafts, err := readClaudePlan(payload)
	if err != nil {
		return nil, err
	}
	return fitPlan(drafts, minutes, excluded)
}

func claudeRequestError(err error) error {
	var netErr net.Error
	switch {
	case errors.Is(err, context.Canceled):
		return genError{"AI generation was canceled", err}
	case errors.Is(err, context.DeadlineExceeded), errors.As(err, &netErr) && netErr.Timeout():
		return genError{"Claude took too long to respond; try again or lower the effort", err}
	}
	return genError{"could not reach the Claude API; check the API server's network connection", err}
}

// claudeStatusError explains a non-200 reply. Anthropic error messages never
// contain the key, so a short excerpt is safe to show to the developer.
func claudeStatusError(code int, payload []byte) error {
	var reply struct {
		Error struct {
			Type    string `json:"type"`
			Message string `json:"message"`
		} `json:"error"`
	}
	_ = json.Unmarshal(payload, &reply)
	detail := strings.Join(strings.Fields(reply.Error.Message), " ")
	if utf8.RuneCountInString(detail) > 200 {
		detail = string([]rune(detail)[:200]) + "…"
	}
	switch {
	case code == http.StatusUnauthorized:
		return errors.New("Claude rejected the API key; check the key in the dev AI panel")
	case code == http.StatusForbidden:
		return errors.New("Claude denied access; check the key's permissions for this model")
	case code == http.StatusNotFound:
		return errors.New("Claude model is not available; check the model in the dev AI panel")
	case code == http.StatusTooManyRequests:
		return errors.New("Claude is rate limiting requests; wait a moment and try again")
	case code == 529 || code >= 500:
		return fmt.Errorf("Claude is unavailable (%d); try again shortly", code)
	case detail != "":
		return fmt.Errorf("Claude rejected the request: %s", detail)
	}
	return fmt.Errorf("Claude rejected the request (%d)", code)
}

// readClaudePlan extracts the structured plan from a Messages API reply,
// skipping thinking blocks.
func readClaudePlan(payload []byte) ([]Activity, error) {
	var reply struct {
		StopReason string `json:"stop_reason"`
		Content    []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		} `json:"content"`
	}
	if err := json.Unmarshal(payload, &reply); err != nil {
		return nil, genError{"could not read the Claude response; try again", err}
	}
	switch reply.StopReason {
	case "refusal":
		return nil, errors.New("AI declined to make this plan; try a different block")
	case "max_tokens", "model_context_window_exceeded":
		return nil, errors.New("AI response was cut off before the plan was finished; try again or lower the effort")
	}
	for _, block := range reply.Content {
		if block.Type != "text" {
			continue
		}
		var plan struct {
			Activities []Activity `json:"activities"`
		}
		if err := json.Unmarshal([]byte(block.Text), &plan); err != nil {
			return nil, genError{"AI returned a plan in an unexpected format; try again", err}
		}
		for i := range plan.Activities {
			plan.Activities[i].Title = truncateRunes(plan.Activities[i].Title, MaxTitleCharacters)
			plan.Activities[i].Description = truncateRunes(plan.Activities[i].Description, MaxDescriptionCharacters)
		}
		return plan.Activities, nil
	}
	return nil, errors.New("AI returned no plan; try again")
}

func truncateRunes(value string, limit int) string {
	if utf8.RuneCountInString(value) <= limit {
		return value
	}
	return string([]rune(value)[:limit])
}
