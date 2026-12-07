package accounts

import (
	"bytes"
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"
)

const testUID = "10000000-0000-4000-8000-000000000001"
const testID = "20000000-0000-4000-8000-000000000001"
const testBase = "https://test.supabase.co"

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func response(v any, status int) *http.Response {
	b, _ := json.Marshal(v)
	return &http.Response{StatusCode: status, Body: io.NopCloser(bytes.NewReader(b)), Header: make(http.Header)}
}
func keyPair(t *testing.T) (*ecdsa.PrivateKey, jwk) {
	t.Helper()
	k, e := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if e != nil {
		t.Fatal(e)
	}
	enc := func(n *big.Int) string { return base64.RawURLEncoding.EncodeToString(n.FillBytes(make([]byte, 32))) }
	return k, jwk{Kid: "test", Alg: "ES256", Kty: "EC", Crv: "P-256", X: enc(k.X), Y: enc(k.Y)}
}
func claims() map[string]any {
	return map[string]any{"iss": testBase + "/auth/v1", "sub": testUID, "aud": "authenticated", "role": "authenticated", "exp": time.Now().Add(time.Hour).Unix()}
}
func tokenFor(t *testing.T, k *ecdsa.PrivateKey, c map[string]any) string {
	t.Helper()
	enc := func(v any) string { b, _ := json.Marshal(v); return base64.RawURLEncoding.EncodeToString(b) }
	unsigned := enc(map[string]string{"alg": "ES256", "kid": "test"}) + "." + enc(c)
	h := sha256.Sum256([]byte(unsigned))
	r, s, e := ecdsa.Sign(rand.Reader, k, h[:])
	if e != nil {
		t.Fatal(e)
	}
	sig := append(r.FillBytes(make([]byte, 32)), s.FillBytes(make([]byte, 32))...)
	return unsigned + "." + base64.RawURLEncoding.EncodeToString(sig)
}
func newMock(t *testing.T, rest func(*http.Request) *http.Response) (http.Handler, string) {
	t.Helper()
	k, j := keyPair(t)
	token := tokenFor(t, k, claims())
	client := &http.Client{Transport: roundTrip(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path == "/auth/v1/.well-known/jwks.json" {
			return response(map[string]any{"keys": []jwk{j}}, 200), nil
		}
		if r.Header.Get("Authorization") != "Bearer "+token || r.Header.Get("apikey") != "public-test-key" {
			t.Error("user token or publishable apikey not forwarded")
		}
		if r.URL.Host != "test.supabase.co" {
			t.Error("untrusted storage host")
		}
		return rest(r), nil
	})}
	return NewHandler(Options{SupabaseURL: testBase, PublishableKey: "public-test-key", AllowedOrigins: []string{"http://localhost:3000"}, HTTPClient: client}), token
}
func request(h http.Handler, token, method, path string, body any) *httptest.ResponseRecorder {
	var b io.Reader
	if body != nil {
		data, _ := json.Marshal(body)
		b = bytes.NewReader(data)
	}
	r := httptest.NewRequest(method, path, b)
	r.Header.Set("Content-Type", "application/json")
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}
func sampleSession() map[string]any {
	return map[string]any{"id": testID, "createdAt": int64(1700000000000), "mode": "lazy", "start": "14:00", "end": "15:00", "source": "curated", "phase": "review", "priorities": "", "budget": "free", "energy": "low", "place": "anywhere", "items": []any{map[string]any{"id": "activity-1", "title": "A walk", "description": "Head outside", "start_time": "14:00", "end_time": "15:00", "locked": false, "status": "done"}}, "feedback": map[string]any{"fit": 5, "energy": 4, "reuse": true}}
}
func sampleSaved() SavedPlan {
	b, _ := json.Marshal(sampleSession())
	return SavedPlan{ID: testID, SchemaVersion: 1, Session: b, Revision: 3, CreatedAt: time.Now(), UpdatedAt: time.Now()}
}
func sampleProfile() Profile {
	return Profile{UserID: testUID, Preferences: Preferences{DayType: "lazy", Energy: "low", Budget: "free", Place: "anywhere", MustDos: []MustDo{}}, PersonalizationEnabled: true, Revision: 1, UpdatedAt: time.Now()}
}
func TestJWTRejectsInvalidClaimsAndSignatures(t *testing.T) {
	k, j := keyPair(t)
	other, _ := keyPair(t)
	calls := 0
	v := &verifier{issuer: testBase + "/auth/v1", now: time.Now, client: &http.Client{Transport: roundTrip(func(r *http.Request) (*http.Response, error) {
		calls++
		return response(map[string]any{"keys": []jwk{j}}, 200), nil
	})}}
	if uid, e := v.verify(context.Background(), tokenFor(t, k, claims())); e != nil || uid != testUID {
		t.Fatalf("valid token: %s %v", uid, e)
	}
	cases := map[string]func(map[string]any){"expired": func(c map[string]any) { c["exp"] = time.Now().Add(-time.Second).Unix() }, "issuer": func(c map[string]any) { c["iss"] = "https://evil.test/auth/v1" }, "audience": func(c map[string]any) { c["aud"] = "anon" }, "future nbf": func(c map[string]any) { c["nbf"] = time.Now().Add(time.Hour).Unix() }, "subject": func(c map[string]any) { c["sub"] = "not-a-uuid" }, "role": func(c map[string]any) { c["role"] = "service_role" }, "missing exp": func(c map[string]any) { delete(c, "exp") }}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			c := claims()
			mutate(c)
			if _, e := v.verify(context.Background(), tokenFor(t, k, c)); e == nil {
				t.Fatal("accepted invalid claims")
			}
		})
	}
	for _, s := range []string{"bad", "a.b.c", tokenFor(t, other, claims()), strings.Repeat("a", 20000)} {
		if _, e := v.verify(context.Background(), s); e == nil {
			t.Fatal("accepted malformed/wrong-signature token")
		}
	}
	c := claims()
	c["aud"] = []string{"other", "authenticated"}
	if _, e := v.verify(context.Background(), tokenFor(t, k, c)); e != nil {
		t.Fatal("valid array audience rejected", e)
	}
	if calls != 1 {
		t.Fatalf("keys not cached: %d", calls)
	}
}
func TestJWTSupportsRSAAndBoundsKeyRefresh(t *testing.T) {
	k, e := rsa.GenerateKey(rand.Reader, 2048)
	if e != nil {
		t.Fatal(e)
	}
	enc := func(v any) string { b, _ := json.Marshal(v); return base64.RawURLEncoding.EncodeToString(b) }
	j := jwk{Kid: "rsa", Alg: "RS256", Kty: "RSA", N: base64.RawURLEncoding.EncodeToString(k.N.Bytes()), E: base64.RawURLEncoding.EncodeToString(big.NewInt(int64(k.E)).Bytes())}
	calls := 0
	now := time.Now()
	v := &verifier{issuer: testBase + "/auth/v1", now: func() time.Time { return now }, client: &http.Client{Transport: roundTrip(func(*http.Request) (*http.Response, error) {
		calls++
		return response(map[string]any{"keys": []jwk{j}}, 200), nil
	})}}
	unsigned := enc(map[string]string{"kid": "rsa", "alg": "RS256"}) + "." + enc(claims())
	digest := sha256.Sum256([]byte(unsigned))
	sig, e := rsa.SignPKCS1v15(rand.Reader, k, crypto.SHA256, digest[:])
	if e != nil {
		t.Fatal(e)
	}
	if _, e = v.verify(context.Background(), unsigned+"."+base64.RawURLEncoding.EncodeToString(sig)); e != nil {
		t.Fatal(e)
	}
	for i := 0; i < 5; i++ {
		_, _ = v.key(context.Background(), "unknown")
	}
	if calls != 1 {
		t.Fatal("unbounded JWKS refresh")
	}
	now = now.Add(31 * time.Second)
	_, _ = v.key(context.Background(), "unknown")
	if calls != 2 {
		t.Fatal("rotation key refresh did not occur")
	}
}
func TestAccountAuthAndCORS(t *testing.T) {
	h, token := newMock(t, func(*http.Request) *http.Response { return response([]SavedPlan{}, 200) })
	if got := request(h, "", "GET", "/saved-plans", nil).Code; got != 401 {
		t.Fatal(got)
	}
	if got := request(h, "broken", "GET", "/saved-plans", nil).Code; got != 401 {
		t.Fatal(got)
	}
	if got := request(h, token, "GET", "/saved-plans", nil).Code; got != 200 {
		t.Fatal(got)
	}
	r := httptest.NewRequest("OPTIONS", "/saved-plans", nil)
	r.Header.Set("Origin", "http://localhost:3000")
	r.Header.Set("Access-Control-Request-Method", "POST")
	r.Header.Set("Access-Control-Request-Headers", "Authorization, Content-Type")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 204 || !strings.Contains(w.Header().Get("Access-Control-Allow-Headers"), "Authorization") {
		t.Fatal(w)
	}
	r.Header.Set("Origin", "https://evil.test")
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatal(w.Code)
	}
	if got := request(NewHandler(Options{}), "", "GET", "/me", nil).Code; got != 503 {
		t.Fatal(got)
	}
}
func TestSavedPlanOwnershipConflictsAndFailures(t *testing.T) {
	for _, tc := range []struct {
		name    string
		exists  bool
		failure bool
		want    int
	}{{"other user's record", false, false, 404}, {"stale revision", true, false, 409}, {"storage failed", false, true, 503}} {
		t.Run(tc.name, func(t *testing.T) {
			h, tok := newMock(t, func(r *http.Request) *http.Response {
				q := r.URL.Query()
				if q.Get("user_id") != "eq."+testUID || q.Get("id") != "eq."+testID {
					t.Error("missing ownership filter")
				}
				if r.Method == "PATCH" && q.Get("revision") != "eq.1" {
					t.Error("missing optimistic filter")
				}
				if tc.failure {
					return response(map[string]string{"error": "secret internal info"}, 500)
				}
				if r.Method == "GET" && tc.exists {
					return response([]SavedPlan{sampleSaved()}, 200)
				}
				return response([]SavedPlan{}, 200)
			})
			w := request(h, tok, "PUT", "/saved-plans/"+testID, map[string]any{"expected_revision": 1, "schema_version": 1, "session": sampleSession()})
			if w.Code != tc.want {
				t.Fatalf("%d %s", w.Code, w.Body)
			}
			if strings.Contains(w.Body.String(), "secret") {
				t.Fatal("upstream error leaked")
			}
		})
	}
}
func TestSavedPlanImportRetryNeverOverwrites(t *testing.T) {
	calls := 0
	h, tok := newMock(t, func(r *http.Request) *http.Response {
		if r.Method == "POST" {
			calls++
			if !strings.Contains(r.Header.Get("Prefer"), "ignore-duplicates") {
				t.Error("unsafe upsert")
			}
			return response([]SavedPlan{}, 200)
		}
		return response([]SavedPlan{sampleSaved()}, 200)
	})
	s := sampleSession()
	input := map[string]any{"id": testID, "schema_version": 1, "session": s}
	if w := request(h, tok, "POST", "/saved-plans", input); w.Code != 200 {
		t.Fatalf("retry %d %s", w.Code, w.Body)
	}
	s["priorities"] = "changed"
	if w := request(h, tok, "POST", "/saved-plans", input); w.Code != 409 {
		t.Fatalf("changed duplicate %d %s", w.Code, w.Body)
	}
	if calls != 2 {
		t.Fatal(calls)
	}
}
func TestRejectsNestedInvalidSessionsBeforeStorage(t *testing.T) {
	cases := map[string]func(map[string]any){
		"overlap":             func(s map[string]any) { s["items"].([]any)[0].(map[string]any)["end_time"] = "16:00" },
		"status":              func(s map[string]any) { s["items"].([]any)[0].(map[string]any)["status"] = "admin" },
		"missing locked":      func(s map[string]any) { delete(s["items"].([]any)[0].(map[string]any), "locked") },
		"bad feedback":        func(s map[string]any) { s["feedback"].(map[string]any)["fit"] = 8 },
		"foreign feedback ID": func(s map[string]any) { s["feedback"].(map[string]any)["completedItemIds"] = []string{"foreign"} },
		"unknown nested":      func(s map[string]any) { s["items"].([]any)[0].(map[string]any)["user_id"] = testUID },
		"wrong ID":            func(s map[string]any) { s["id"] = testUID },
		"duration":            func(s map[string]any) { s["end"] = "14:10" },
		"timer":               func(s map[string]any) { s["timerElapsedMs"] = -1 },
		"must dos":            func(s map[string]any) { s["mustDos"] = []MustDo{{Title: "x", DurationMinutes: 0}} },
		"duplicate must-do titles": func(s map[string]any) {
			s["mustDos"] = []MustDo{{Title: "Read", DurationMinutes: 15}, {Title: "read!", DurationMinutes: 20}}
		},
		"control must-do title":  func(s map[string]any) { s["mustDos"] = []MustDo{{Title: "Read\n", DurationMinutes: 15}} },
		"control activity title": func(s map[string]any) { s["items"].([]any)[0].(map[string]any)["title"] = "Walk\n" },
		"control excluded title": func(s map[string]any) { s["excludedTitles"] = []string{"Read\t"} },
	}
	h, tok := newMock(t, func(*http.Request) *http.Response {
		t.Error("invalid session reached storage")
		return response(nil, 500)
	})
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			s := sampleSession()
			mutate(s)
			w := request(h, tok, "POST", "/saved-plans", map[string]any{"id": testID, "schema_version": 1, "session": s})
			if w.Code != 400 {
				t.Fatalf("%d %s", w.Code, w.Body)
			}
		})
	}
}
func TestProfileCreationIsIdempotentAndPatchChecksRevision(t *testing.T) {
	gets, creates := 0, 0
	h, tok := newMock(t, func(r *http.Request) *http.Response {
		if r.URL.Path == "/rest/v1/plan_feedback" {
			return response([]feedbackRow{}, 200)
		}
		switch r.Method {
		case "GET":
			gets++
			if gets == 1 {
				return response([]Profile{}, 200)
			}
			return response([]Profile{sampleProfile()}, 200)
		case "POST":
			creates++
			if r.URL.Query().Get("on_conflict") != "user_id" || !strings.Contains(r.Header.Get("Prefer"), "ignore-duplicates") {
				t.Error("unsafe profile creation")
			}
			return response([]Profile{}, 200)
		case "PATCH":
			if r.URL.Query().Get("revision") != "eq.1" {
				t.Error("missing revision filter")
			}
			return response([]Profile{}, 200)
		}
		return response(nil, 500)
	})
	if w := request(h, tok, "GET", "/me", nil); w.Code != 200 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if creates != 1 {
		t.Fatal(creates)
	}
	if w := request(h, tok, "PATCH", "/me", map[string]any{"expected_revision": 1, "display_name": "New name"}); w.Code != 409 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
}

func TestProfileRejectsNormalizedDuplicateAndControlMustDoTitles(t *testing.T) {
	cases := map[string][]MustDo{
		"case and spacing variants": {{Title: "Read", DurationMinutes: 15}, {Title: " read ", DurationMinutes: 20}},
		"punctuation variants":      {{Title: "Read!", DurationMinutes: 15}, {Title: "read", DurationMinutes: 20}},
		"control character":         {{Title: "Read\u001b", DurationMinutes: 15}},
		"punctuation only":          {{Title: "---", DurationMinutes: 15}},
	}
	for name, mustDos := range cases {
		t.Run(name, func(t *testing.T) {
			storageCalls := 0
			h, token := newMock(t, func(r *http.Request) *http.Response {
				storageCalls++
				if r.Method != "GET" || r.URL.Path != "/rest/v1/profiles" {
					t.Errorf("invalid preferences reached storage: %s %s", r.Method, r.URL.Path)
				}
				return response([]Profile{sampleProfile()}, 200)
			})
			preferences := Preferences{DayType: "lazy", Energy: "low", Budget: "free", Place: "anywhere", MustDos: mustDos}
			w := request(h, token, "PATCH", "/me", map[string]any{"expected_revision": 1, "preferences": preferences})
			if w.Code != 400 {
				t.Fatalf("status %d: %s", w.Code, w.Body)
			}
			if storageCalls != 1 {
				t.Fatalf("invalid preferences caused %d storage calls; want profile lookup only", storageCalls)
			}
		})
	}
}

func TestPersonalizationResetExcludesOldFeedbackAndKeepsPlans(t *testing.T) {
	cutoff := time.Now()
	p := sampleProfile()
	p.LearningResetAt = &cutoff
	yes, no := true, false
	h, tok := newMock(t, func(r *http.Request) *http.Response {
		switch r.URL.Path {
		case "/rest/v1/profiles":
			return response([]Profile{p}, 200)
		case "/rest/v1/rpc/reset_personalization":
			p.Revision++
			return response([]Profile{p}, 200)
		case "/rest/v1/plan_feedback":
			if r.URL.Query().Get("submitted_at") != "gt."+cutoff.Format(time.RFC3339Nano) {
				t.Error("missing server cutoff")
			}
			return response([]feedbackRow{{DayType: "active", Feedback: Feedback{Fit: 5, Reuse: &yes, Changes: "Old feedback"}, DoneTitles: []string{"Old walk"}, SubmittedAt: cutoff.Add(-time.Second)}, {DayType: "focus", Feedback: Feedback{Fit: 5, Reuse: &yes, Changes: "Take shorter breaks"}, DoneTitles: []string{"Read", "read"}, SubmittedAt: cutoff.Add(time.Second)}, {DayType: "lazy", Feedback: Feedback{Fit: 2, Reuse: &no, Changes: "Keep outside walks"}, DoneTitles: []string{"Scroll"}, SubmittedAt: cutoff.Add(time.Second)}}, 200)
		default:
			t.Fatal("reset touched plans", r.URL.Path)
			return nil
		}
	})
	w := request(h, tok, "DELETE", "/me/personalization", nil)
	var me Me
	_ = json.Unmarshal(w.Body.Bytes(), &me)
	if w.Code != 200 || me.Profile.Revision != 2 || me.Personalization.FeedbackCount != 2 || len(me.Personalization.FavoriteTitles) != 1 || me.Personalization.FavoriteTitles[0] != "Read" || len(me.Personalization.AvoidedTitles) != 1 || me.Personalization.PreferredDayType == nil || *me.Personalization.PreferredDayType != "focus" || !reflect.DeepEqual(me.Personalization.FeedbackNotes, []string{"Take shorter breaks", "Keep outside walks"}) {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
}

func TestPersonalizationCompactsRecentWrittenFeedback(t *testing.T) {
	yes := true
	profile := sampleProfile()
	rows := []feedbackRow{
		{Feedback: Feedback{Fit: 5, Reuse: &yes, Changes: "  I prefer calm starts.\nPlease avoid crowds. "}, SubmittedAt: time.Now()},
		{Feedback: Feedback{Fit: 4, Reuse: &yes, Changes: "I prefer calm starts. Please avoid crowds."}, SubmittedAt: time.Now().Add(-time.Second)},
		{Feedback: Feedback{Fit: 4, Reuse: &yes, Changes: strings.Repeat("x", 250) + "\u001bunsafe"}, SubmittedAt: time.Now().Add(-2 * time.Second)},
	}
	for i := 0; i < 6; i++ {
		rows = append(rows, feedbackRow{Feedback: Feedback{Fit: 4, Reuse: &yes, Changes: fmt.Sprintf("Note %d", i)}, SubmittedAt: time.Now().Add(time.Duration(-3-i) * time.Second)})
	}
	h, token := newMock(t, func(r *http.Request) *http.Response {
		switch r.URL.Path {
		case "/rest/v1/profiles":
			return response([]Profile{profile}, 200)
		case "/rest/v1/plan_feedback":
			return response(rows, 200)
		default:
			t.Fatal("unexpected storage request", r.URL)
			return nil
		}
	})
	w := request(h, token, "GET", "/me", nil)
	var me Me
	_ = json.Unmarshal(w.Body.Bytes(), &me)
	notes := me.Personalization.FeedbackNotes
	if w.Code != 200 || len(notes) != 6 || notes[0] != "I prefer calm starts. Please avoid crowds." || len([]rune(notes[1])) != 240 || !strings.HasSuffix(notes[1], "...") || notes[2] != "Note 0" || notes[5] != "Note 3" {
		t.Fatalf("%d notes=%q body=%s", w.Code, notes, w.Body)
	}
	if strings.ContainsRune(notes[1], '\u001b') {
		t.Fatalf("control character retained in note: %q", notes[1])
	}
}

func TestPersonalizationDisabledReturnsNoWrittenFeedback(t *testing.T) {
	profile := sampleProfile()
	profile.PersonalizationEnabled = false
	h, token := newMock(t, func(r *http.Request) *http.Response {
		if r.URL.Path == "/rest/v1/profiles" {
			return response([]Profile{profile}, 200)
		}
		t.Fatal("disabled personalization read feedback", r.URL)
		return nil
	})
	w := request(h, token, "GET", "/me", nil)
	var me Me
	_ = json.Unmarshal(w.Body.Bytes(), &me)
	if w.Code != 200 || me.Personalization.FeedbackNotes == nil || len(me.Personalization.FeedbackNotes) != 0 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
}

func TestSavedFifteenMinuteRescueAndTimerFields(t *testing.T) {
	s := sampleSession()
	s["end"] = "14:15"
	s["items"].([]any)[0].(map[string]any)["end_time"] = "14:15"
	s["activeItemId"] = "activity-1"
	s["timerElapsedMs"] = 1234
	s["timerStartedAt"] = int64(1700000001000)
	s["reminders"] = true
	h, tok := newMock(t, func(r *http.Request) *http.Response {
		var body struct {
			Session map[string]any `json:"session"`
		}
		if e := json.NewDecoder(r.Body).Decode(&body); e != nil {
			t.Fatal(e)
		}
		if body.Session["timerElapsedMs"] != float64(1234) || body.Session["reminders"] != true {
			t.Fatal("optional fields dropped")
		}
		saved := sampleSaved()
		saved.Session, _ = json.Marshal(body.Session)
		return response([]SavedPlan{saved}, 201)
	})
	w := request(h, tok, "POST", "/saved-plans", map[string]any{"id": testID, "schema_version": 1, "session": s})
	if w.Code != 201 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
}

func TestHistoriesPaginateAndPersonalizationCapsUniqueTitles(t *testing.T) {
	yes := true
	feedbackCalls, planCalls := 0, 0
	h, tok := newMock(t, func(r *http.Request) *http.Response {
		switch r.URL.Path {
		case "/rest/v1/profiles":
			return response([]Profile{sampleProfile()}, 200)
		case "/rest/v1/plan_feedback":
			feedbackCalls++
			offset := r.URL.Query().Get("offset")
			rows := []feedbackRow{}
			if offset == "0" {
				for i := 0; i < 200; i++ {
					rows = append(rows, feedbackRow{DayType: "focus", Feedback: Feedback{Fit: 5, Reuse: &yes}, DoneTitles: []string{string(rune('A' + i))}, SubmittedAt: time.Now()})
				}
			} else if offset == "200" {
				rows = append(rows, feedbackRow{DayType: "focus", Feedback: Feedback{Fit: 5, Reuse: &yes}, DoneTitles: []string{"Last"}, SubmittedAt: time.Now()})
			} else {
				t.Fatal("bad pagination", offset)
			}
			return response(rows, 200)
		case "/rest/v1/saved_plans":
			planCalls++
			rows := []SavedPlan{}
			if r.URL.Query().Get("offset") == "0" {
				for i := 0; i < 20; i++ {
					rows = append(rows, sampleSaved())
				}
			} else if r.URL.Query().Get("offset") == "20" {
				rows = append(rows, sampleSaved())
			}
			return response(rows, 200)
		}
		t.Fatal(r.URL.Path)
		return nil
	})
	w := request(h, tok, "GET", "/me", nil)
	var me Me
	_ = json.Unmarshal(w.Body.Bytes(), &me)
	if w.Code != 200 || me.Personalization.FeedbackCount != 201 || len(me.Personalization.FavoriteTitles) != 20 || feedbackCalls != 2 {
		t.Fatalf("%d %s calls%d", w.Code, w.Body, feedbackCalls)
	}
	w = request(h, tok, "GET", "/saved-plans", nil)
	var saved struct {
		Plans []SavedPlan `json:"plans"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &saved)
	if w.Code != 200 || len(saved.Plans) != 21 || planCalls != 2 {
		t.Fatalf("%d plans%d calls%d", w.Code, len(saved.Plans), planCalls)
	}
}

func TestNewestQualifyingFeedbackResolvesTitleConflicts(t *testing.T) {
	yes, no := true, false
	h, tok := newMock(t, func(r *http.Request) *http.Response {
		if r.URL.Path == "/rest/v1/profiles" {
			return response([]Profile{sampleProfile()}, 200)
		}
		return response([]feedbackRow{
			{DayType: "active", Feedback: Feedback{Fit: 5, Reuse: &yes}, DoneTitles: []string{"Walk"}},
			{DayType: "focus", Feedback: Feedback{Fit: 2, Reuse: &no}, DoneTitles: []string{"Read"}},
			{DayType: "active", Feedback: Feedback{Fit: 2, Reuse: &no}, DoneTitles: []string{"walk"}},
			{DayType: "focus", Feedback: Feedback{Fit: 5, Reuse: &yes}, DoneTitles: []string{"read"}},
		}, 200)
	})
	w := request(h, tok, "GET", "/me", nil)
	var me Me
	_ = json.Unmarshal(w.Body.Bytes(), &me)
	if w.Code != 200 || len(me.Personalization.FavoriteTitles) != 1 || me.Personalization.FavoriteTitles[0] != "Walk" || len(me.Personalization.AvoidedTitles) != 1 || me.Personalization.AvoidedTitles[0] != "Read" {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
}
func TestSuccessfulSaveReadAndRevisionDelete(t *testing.T) {
	h, tok := newMock(t, func(r *http.Request) *http.Response {
		if r.Method == "PATCH" {
			if r.URL.Query().Get("revision") != "eq.2" {
				t.Error("incorrect save revision")
			}
			var fields map[string]json.RawMessage
			_ = json.NewDecoder(r.Body).Decode(&fields)
			if _, exists := fields["user_id"]; exists {
				t.Error("update attempts ownership change")
			}
			return response([]SavedPlan{sampleSaved()}, 200)
		}
		if r.Method == "DELETE" {
			if r.URL.Query().Get("revision") != "eq.3" {
				t.Error("incorrect delete revision")
			}
			return response([]SavedPlan{sampleSaved()}, 200)
		}
		return response([]SavedPlan{sampleSaved()}, 200)
	})
	w := request(h, tok, "PUT", "/saved-plans/"+testID, map[string]any{"expected_revision": 2, "schema_version": 1, "session": sampleSession()})
	var saved SavedPlan
	_ = json.Unmarshal(w.Body.Bytes(), &saved)
	if w.Code != 200 || saved.Revision != 3 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if w = request(h, tok, "GET", "/saved-plans/"+testID, nil); w.Code != 200 {
		t.Fatal(w.Code)
	}
	if w = request(h, tok, "DELETE", "/saved-plans/"+testID+"?revision=3", nil); w.Code != 204 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
}

func TestSavedSchedulesRejectGapsAndAcceptAdjacentActivities(t *testing.T) {
	cases := map[string]func(map[string]any){
		"leading":  func(s map[string]any) { s["items"].([]any)[0].(map[string]any)["start_time"] = "14:01" },
		"trailing": func(s map[string]any) { s["items"].([]any)[0].(map[string]any)["end_time"] = "14:59" },
		"internal": func(s map[string]any) {
			s["items"].([]any)[0].(map[string]any)["end_time"] = "14:20"
			s["items"] = append(s["items"].([]any), map[string]any{"id": "activity-2", "title": "Read", "description": "Open a book", "start_time": "14:21", "end_time": "15:00", "locked": false, "status": "pending"})
		},
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			h, tok := newMock(t, func(*http.Request) *http.Response { t.Error("schedule gap reached storage"); return response(nil, 500) })
			s := sampleSession()
			mutate(s)
			w := request(h, tok, "POST", "/saved-plans", map[string]any{"id": testID, "schema_version": 1, "session": s})
			if w.Code != 400 {
				t.Fatalf("%d %s", w.Code, w.Body)
			}
		})
	}
	h, tok := newMock(t, func(*http.Request) *http.Response { return response([]SavedPlan{sampleSaved()}, 201) })
	s := sampleSession()
	s["items"].([]any)[0].(map[string]any)["end_time"] = "14:20"
	s["items"] = append(s["items"].([]any), map[string]any{"id": "activity-2", "title": "Read", "description": "Open a book", "start_time": "14:20", "end_time": "15:00", "locked": true, "status": "pending"})
	w := request(h, tok, "POST", "/saved-plans", map[string]any{"id": testID, "schema_version": 1, "session": s})
	if w.Code != 201 {
		t.Fatalf("adjacent schedule %d %s", w.Code, w.Body)
	}
}
