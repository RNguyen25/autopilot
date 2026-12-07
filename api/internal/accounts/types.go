// Package accounts authenticates account routes and persists through Supabase's
// user-scoped Data API. It never needs a privileged database key.
package accounts

import (
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"autopilot/api/internal/generator"
)

type MustDo struct {
	Title           string `json:"title"`
	DurationMinutes int    `json:"duration_minutes"`
}
type Preferences struct {
	DayType string   `json:"day_type"`
	Energy  string   `json:"energy"`
	Budget  string   `json:"budget"`
	Place   string   `json:"place"`
	MustDos []MustDo `json:"must_dos"`
}
type Item struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	StartTime   string `json:"start_time"`
	EndTime     string `json:"end_time"`
	Locked      *bool  `json:"locked"`
	Status      string `json:"status"`
}
type Feedback struct {
	Fit              int      `json:"fit"`
	Energy           int      `json:"energy"`
	Reuse            *bool    `json:"reuse"`
	CompletedItemIDs []string `json:"completedItemIds,omitempty"`
	Changes          string   `json:"changes,omitempty"`
	SubmittedAt      *int64   `json:"submittedAt,omitempty"`
}
type Session struct {
	ID             string    `json:"id"`
	CreatedAt      int64     `json:"createdAt"`
	Mode           string    `json:"mode"`
	Start          string    `json:"start"`
	End            string    `json:"end"`
	Source         string    `json:"source"`
	Phase          string    `json:"phase"`
	Items          []Item    `json:"items"`
	Priorities     *string   `json:"priorities"`
	Budget         string    `json:"budget"`
	Energy         string    `json:"energy"`
	Place          string    `json:"place,omitempty"`
	MustDos        []MustDo  `json:"mustDos,omitempty"`
	ExcludedTitles []string  `json:"excludedTitles,omitempty"`
	Feedback       *Feedback `json:"feedback,omitempty"`
	UpdatedAt      *int64    `json:"updatedAt,omitempty"`
	ActiveItemID   string    `json:"activeItemId,omitempty"`
	TimerStartedAt *int64    `json:"timerStartedAt,omitempty"`
	TimerElapsedMs *int64    `json:"timerElapsedMs,omitempty"`
	Reminders      *bool     `json:"reminders,omitempty"`
}
type Profile struct {
	UserID                 string      `json:"user_id"`
	DisplayName            string      `json:"display_name"`
	Preferences            Preferences `json:"preferences"`
	PersonalizationEnabled bool        `json:"personalization_enabled"`
	LearningResetAt        *time.Time  `json:"learning_reset_at"`
	Revision               int64       `json:"revision"`
	UpdatedAt              time.Time   `json:"updated_at"`
}
type Personalization struct {
	FavoriteTitles   []string `json:"favorite_titles"`
	AvoidedTitles    []string `json:"avoided_titles"`
	FeedbackNotes    []string `json:"feedback_notes"`
	PreferredDayType *string  `json:"preferred_day_type"`
	FeedbackCount    int      `json:"feedback_count"`
}
type Me struct {
	Profile         Profile         `json:"profile"`
	Personalization Personalization `json:"personalization"`
}
type SavedPlan struct {
	ID            string          `json:"id"`
	SchemaVersion int             `json:"schema_version"`
	Session       json.RawMessage `json:"session"`
	Revision      int64           `json:"revision"`
	CreatedAt     time.Time       `json:"created_at"`
	UpdatedAt     time.Time       `json:"updated_at"`
}

var uuidPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func validUUID(s string) bool {
	return uuidPattern.MatchString(s) && s != "00000000-0000-0000-0000-000000000000"
}
func oneOf(s string, values ...string) bool {
	for _, v := range values {
		if s == v {
			return true
		}
	}
	return false
}
func validText(s string, min, max int) bool {
	n := utf8.RuneCountInString(strings.TrimSpace(s))
	return n >= min && utf8.RuneCountInString(s) <= max && !strings.ContainsRune(s, '\x00')
}
func validTitle(s string, min, max int) bool {
	return validText(s, min, max) && !strings.ContainsFunc(s, unicode.IsControl)
}
func validDay(s string) bool {
	return oneOf(s, "lazy", "focus", "recovery", "social", "errands", "active")
}
func validMustDos(ds []MustDo) bool {
	if len(ds) > 4 {
		return false
	}
	seen := make([]string, 0, len(ds))
	for _, d := range ds {
		if !validTitle(d.Title, 1, 120) || generator.SameTitle(d.Title, "") || d.DurationMinutes < 1 || d.DurationMinutes > 480 {
			return false
		}
		for _, prior := range seen {
			if generator.SameTitle(d.Title, prior) {
				return false
			}
		}
		seen = append(seen, d.Title)
	}
	return true
}
func (p Preferences) valid() bool {
	return validDay(p.DayType) && oneOf(p.Energy, "low", "medium", "high") && oneOf(p.Budget, "free", "low", "flexible") && oneOf(p.Place, "anywhere", "home", "outside") && p.MustDos != nil && validMustDos(p.MustDos)
}
func minutes(s string) (int, bool) {
	t, e := time.Parse("15:04", s)
	return t.Hour()*60 + t.Minute(), e == nil && len(s) == 5 && t.Format("15:04") == s
}
func timestamp(t int64) bool { return t > 0 && t <= 253402300799999 }
func (s Session) validate(outerID string) error {
	bad := errors.New("Session contains invalid fields, activities, feedback, or times.")
	start, a := minutes(s.Start)
	end, b := minutes(s.End)
	if !validUUID(s.ID) || s.ID != outerID || !timestamp(s.CreatedAt) || !validDay(s.Mode) || !a || !b || end-start < 15 || end-start > 480 || !oneOf(s.Source, "curated", "ai") || !oneOf(s.Phase, "review", "running", "complete") || !oneOf(s.Budget, "free", "low", "flexible") || !oneOf(s.Energy, "low", "medium", "high") || !oneOf(s.Place, "", "anywhere", "home", "outside") || (s.Priorities == nil || !validText(*s.Priorities, 0, 2000)) || !validMustDos(s.MustDos) || len(s.Items) < 1 || len(s.Items) > 64 || len(s.ExcludedTitles) > 50 {
		return bad
	}
	ids := map[string]bool{}
	cursor := start
	for _, it := range s.Items {
		x, ok := minutes(it.StartTime)
		y, ok2 := minutes(it.EndTime)
		if !validText(it.ID, 1, 120) || ids[it.ID] || !validTitle(it.Title, 1, 120) || !validText(it.Description, 1, 2000) || !ok || !ok2 || x != cursor || y <= x || y > end || it.Locked == nil || !oneOf(it.Status, "pending", "done", "skipped") {
			return bad
		}
		ids[it.ID] = true
		cursor = y
	}
	if cursor != end {
		return bad
	}
	for _, title := range s.ExcludedTitles {
		if !validTitle(title, 1, 120) {
			return bad
		}
	}
	if s.ActiveItemID != "" && !ids[s.ActiveItemID] {
		return bad
	}
	for _, t := range []*int64{s.UpdatedAt, s.TimerStartedAt} {
		if t != nil && !timestamp(*t) {
			return bad
		}
	}
	if s.TimerElapsedMs != nil && (*s.TimerElapsedMs < 0 || *s.TimerElapsedMs > 86400000) {
		return bad
	}
	if f := s.Feedback; f != nil {
		if f.Fit < 1 || f.Fit > 5 || f.Energy < 1 || f.Energy > 5 || f.Reuse == nil || len(f.CompletedItemIDs) > 64 || !validText(f.Changes, 0, 2000) || (f.SubmittedAt != nil && !timestamp(*f.SubmittedAt)) {
			return bad
		}
		seen := map[string]bool{}
		for _, id := range f.CompletedItemIDs {
			if !ids[id] || seen[id] {
				return bad
			}
			seen[id] = true
		}
	}
	return nil
}

// encoding/json matches field names without case sensitivity. Reject such
// aliases before storing raw JSON, since the canonical JSON and SQL use exact
// keys, and preserve the client's optional fields without rewriting them.
func canonicalSessionJSON(raw json.RawMessage) bool {
	var s map[string]json.RawMessage
	if json.Unmarshal(raw, &s) != nil || s == nil || !onlyKeys(s, "id createdAt mode start end source phase items priorities budget energy place mustDos excludedTitles feedback updatedAt activeItemId timerStartedAt timerElapsedMs reminders") {
		return false
	}
	var items []map[string]json.RawMessage
	if json.Unmarshal(s["items"], &items) != nil {
		return false
	}
	for _, it := range items {
		if !onlyKeys(it, "id title description start_time end_time locked status") {
			return false
		}
	}
	if f, ok := s["feedback"]; ok && string(f) != "null" {
		var fields map[string]json.RawMessage
		if json.Unmarshal(f, &fields) != nil || !onlyKeys(fields, "fit energy reuse completedItemIds changes submittedAt") {
			return false
		}
	}
	if ds, ok := s["mustDos"]; ok && string(ds) != "null" {
		var fields []map[string]json.RawMessage
		if json.Unmarshal(ds, &fields) != nil {
			return false
		}
		for _, d := range fields {
			if !onlyKeys(d, "title duration_minutes") {
				return false
			}
		}
	}
	if place, ok := s["place"]; ok && string(place) != "null" {
		var p string
		if json.Unmarshal(place, &p) != nil || !oneOf(p, "anywhere", "home", "outside") {
			return false
		}
	}
	return true
}
func onlyKeys(fields map[string]json.RawMessage, allowed string) bool {
	for key := range fields {
		found := false
		for _, name := range strings.Fields(allowed) {
			if key == name {
				found = true
				break
			}
		}
		if !found {
			return false
		}
	}
	return true
}
