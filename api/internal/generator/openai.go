package generator

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

type OpenAI struct {
	APIKey string
	Model  string
	Client *http.Client
}

func (g OpenAI) Generate(ctx context.Context, minutes int, excluded []string) ([]Activity, error) {
	model := g.Model
	if model == "" {
		model = "gpt-4o-mini"
	}
	client := g.Client
	if client == nil {
		client = &http.Client{Timeout: 25 * time.Second}
	}
	schema := map[string]any{
		"type": "object", "additionalProperties": false,
		"properties": map[string]any{"activities": map[string]any{"type": "array", "items": map[string]any{
			"type": "object", "additionalProperties": false,
			"properties": map[string]any{"title": map[string]any{"type": "string"}, "description": map[string]any{"type": "string"}, "duration_minutes": map[string]any{"type": "integer"}},
			"required":   []string{"title", "description", "duration_minutes"},
		}}}, "required": []string{"activities"},
	}
	requestBody := map[string]any{
		"model": model, "store": false,
		"instructions": "Create a calm, realistic Lazy-mode schedule for a free block. Return useful, specific activities with low pressure. Each duration must be positive; durations must sum exactly to the requested minutes. Avoid excluded titles and close variants. No setup, shopping, or calendar integrations.",
		"input":        fmt.Sprintf("Fill exactly %d minutes. Excluded activities: %s. Use 1 to 8 ordered activities with short descriptions.", minutes, strings.Join(excluded, ", ")),
		"text":         map[string]any{"format": map[string]any{"type": "json_schema", "name": "lazy_schedule", "strict": true, "schema": schema}},
	}
	body, err := json.Marshal(requestBody)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.openai.com/v1/responses", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+g.APIKey)
	req.Header.Set("Content-Type", "application/json")
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("AI generation failed: %w", err)
	}
	defer resp.Body.Close()
	payload, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("AI service returned %s", resp.Status)
	}
	var response struct {
		Status string `json:"status"`
		Output []struct {
			Content []struct {
				Type string `json:"type"`
				Text string `json:"text"`
			} `json:"content"`
		} `json:"output"`
	}
	if err := json.Unmarshal(payload, &response); err != nil {
		return nil, fmt.Errorf("could not read AI response: %w", err)
	}
	if response.Status != "completed" {
		return nil, errors.New("AI generation did not complete")
	}
	for _, output := range response.Output {
		for _, content := range output.Content {
			if content.Type != "output_text" {
				continue
			}
			var plan struct {
				Activities []Activity `json:"activities"`
			}
			if err := json.Unmarshal([]byte(content.Text), &plan); err != nil {
				return nil, fmt.Errorf("could not read AI plan: %w", err)
			}
			if err := Validate(plan.Activities, minutes); err != nil {
				return nil, err
			}
			return plan.Activities, nil
		}
	}
	return nil, errors.New("AI generation returned no plan")
}
