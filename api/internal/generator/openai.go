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
)

const (
	defaultModel   = "gpt-4o-mini"
	defaultBaseURL = "https://api.openai.com/v1"
)

// OpenAI drafts plans with the OpenAI Responses API and strict structured
// output. APIKey is read on the server and sent only to OpenAI.
type OpenAI struct {
	APIKey  string
	Model   string       // defaults to gpt-4o-mini
	BaseURL string       // defaults to https://api.openai.com/v1
	Client  *http.Client // defaults to a client with a 25-second timeout
}

func (g OpenAI) Generate(ctx context.Context, input Input) ([]Activity, error) {
	instructions, err := buildInstructions(input.DayType)
	if err != nil {
		return nil, err
	}
	userInput, err := buildInput(input)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(g.APIKey) == "" {
		return nil, errors.New("OPENAI_API_KEY is not set on the API server")
	}
	model := cmp.Or(g.Model, defaultModel)
	client := g.Client
	if client == nil {
		client = &http.Client{Timeout: 25 * time.Second}
	}
	body, err := json.Marshal(map[string]any{
		"model":        model,
		"store":        false,
		"instructions": instructions,
		"input":        userInput,
		"text": map[string]any{"format": map[string]any{
			"type": "json_schema", "name": "autopilot_schedule", "strict": true, "schema": planSchema,
		}},
	})
	if err != nil {
		return nil, err
	}
	url := strings.TrimRight(cmp.Or(g.BaseURL, defaultBaseURL), "/") + "/responses"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+g.APIKey)
	req.Header.Set("Content-Type", "application/json")
	resp, err := client.Do(req)
	if err != nil {
		return nil, requestError(err)
	}
	defer resp.Body.Close()
	payload, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, requestError(err)
	}
	if resp.StatusCode != http.StatusOK {
		return nil, statusError(resp.StatusCode, resp.Status, payload, model)
	}
	drafts, err := readPlan(payload)
	if err != nil {
		return nil, err
	}
	return fitPlan(drafts, input.Minutes, input.ExcludedTitles)
}

// genError keeps a readable message while preserving the cause for errors.Is.
type genError struct {
	msg string
	err error
}

func (e genError) Error() string { return e.msg }
func (e genError) Unwrap() error { return e.err }

func requestError(err error) error {
	var netErr net.Error
	switch {
	case errors.Is(err, context.Canceled):
		return genError{"AI generation was canceled", err}
	case errors.Is(err, context.DeadlineExceeded), errors.As(err, &netErr) && netErr.Timeout():
		return genError{"AI generation timed out; try again", err}
	}
	return genError{"could not reach OpenAI; check the API server's network connection", err}
}

// statusError explains a non-200 reply without echoing credentials back.
func statusError(code int, status string, payload []byte, model string) error {
	var reply struct {
		Error struct {
			Message string `json:"message"`
			Code    string `json:"code"`
		} `json:"error"`
	}
	_ = json.Unmarshal(payload, &reply)
	switch {
	case code == http.StatusUnauthorized:
		return errors.New("OpenAI rejected the API key; check OPENAI_API_KEY on the API server")
	case code == http.StatusForbidden:
		return fmt.Errorf("OpenAI denied access (%s); check the project's model access", status)
	case code == http.StatusNotFound:
		return fmt.Errorf("OpenAI model %q is not available; check OPENAI_MODEL", model)
	case code == http.StatusTooManyRequests && reply.Error.Code == "insufficient_quota":
		return errors.New("OpenAI quota is used up; check the account's billing")
	case code == http.StatusTooManyRequests:
		return errors.New("OpenAI is rate limiting requests; wait a moment and try again")
	case code >= 500:
		return fmt.Errorf("OpenAI is unavailable (%s); try again shortly", status)
	}
	if message := strings.TrimSpace(reply.Error.Message); message != "" {
		if runes := []rune(message); len(runes) > 200 {
			message = string(runes[:200]) + "…"
		}
		return fmt.Errorf("OpenAI rejected the request (%s): %s", status, message)
	}
	return fmt.Errorf("OpenAI rejected the request (%s)", status)
}

// readPlan extracts the structured plan from a Responses API reply.
func readPlan(payload []byte) ([]Activity, error) {
	var reply struct {
		Status string `json:"status"`
		Error  *struct {
			Message string `json:"message"`
		} `json:"error"`
		Output []struct {
			Content []struct {
				Type string `json:"type"`
				Text string `json:"text"`
			} `json:"content"`
		} `json:"output"`
	}
	if err := json.Unmarshal(payload, &reply); err != nil {
		return nil, genError{"could not read the OpenAI response; try again", err}
	}
	switch reply.Status {
	case "completed":
	case "incomplete":
		return nil, errors.New("AI response was cut off before the plan was finished; try again")
	case "failed":
		if reply.Error != nil && reply.Error.Message != "" {
			return nil, fmt.Errorf("AI generation failed: %s", reply.Error.Message)
		}
		return nil, errors.New("AI generation failed; try again")
	default:
		return nil, fmt.Errorf("AI generation did not complete (status %q); try again", reply.Status)
	}
	for _, output := range reply.Output {
		for _, content := range output.Content {
			switch content.Type {
			case "refusal":
				return nil, errors.New("AI declined to make this plan; try a different block")
			case "output_text":
				var plan struct {
					Activities []Activity `json:"activities"`
				}
				if err := json.Unmarshal([]byte(content.Text), &plan); err != nil {
					return nil, genError{"AI returned a plan in an unexpected format; try again", err}
				}
				return plan.Activities, nil
			}
		}
	}
	return nil, errors.New("AI returned no plan; try again")
}
