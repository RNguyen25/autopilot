package accounts

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func sampleGroup() Group {
	saved := sampleSaved()
	return Group{ID: testID, OwnerID: testUID, Name: "Our afternoon", Session: saved.Session, Assignments: map[string][]string{}, Revision: 1, CreatedAt: saved.CreatedAt, UpdatedAt: saved.UpdatedAt}
}
func TestGroupsCreateAndForwardUserJWT(t *testing.T) {
	g := sampleGroup()
	calls := 0
	invite := ""
	h, token := newMock(t, func(r *http.Request) *http.Response {
		calls++
		if r.URL.Path == "/rest/v1/social_profiles" {
			return response([]socialProfile{{UserID: testUID, Handle: "alex", DisplayName: "Alex"}}, 200)
		}
		if r.URL.Path == "/rest/v1/group_members" {
			return response([]GroupMember{{UserID: testUID, DisplayName: "Alex"}}, 200)
		}
		if r.URL.Path != "/rest/v1/rpc/group_action" || r.Method != "POST" {
			t.Fatal("unexpected group storage route", r.URL)
		}
		var body struct {
			Payload map[string]json.RawMessage `json:"payload"`
		}
		if e := json.NewDecoder(r.Body).Decode(&body); e != nil {
			t.Fatal(e)
		}
		if string(body.Payload["action"]) != "\"create\"" || body.Payload["owner_id"] != nil {
			t.Fatal("caller can choose ownership", body)
		}
		_ = json.Unmarshal(body.Payload["invite_token"], &invite)
		if len(invite) != 43 {
			t.Fatal("weak invitation token", invite)
		}
		return response(map[string]any{"group": g}, 200)
	})
	w := request(h, token, "POST", "/groups", map[string]any{"name": "Our afternoon", "display_name": "Alex", "session": sampleSession()})
	if w.Code != 201 || calls != 4 || !strings.Contains(w.Body.String(), invite) || !strings.Contains(w.Body.String(), "Alex") {
		t.Fatalf("create failed: %d %s", w.Code, w.Body)
	}
}
func TestGroupsRoutesAuthCORSAndValidation(t *testing.T) {
	h, token := newMock(t, func(r *http.Request) *http.Response { t.Fatal("invalid request reached storage", r.URL); return nil })
	for _, path := range []string{"/groups", "/groups/" + testID, "/groups/join", "/groups/" + testID + "/invite", "/groups/" + testID + "/leave"} {
		method := "POST"
		if path == "/groups" || path == "/groups/"+testID {
			method = "GET"
		}
		if w := request(h, "", method, path, nil); w.Code != 401 {
			t.Fatalf("unauthed %s: %d", path, w.Code)
		}
		r := httptest.NewRequest("OPTIONS", path, nil)
		r.Header.Set("Origin", "http://localhost:3000")
		r.Header.Set("Access-Control-Request-Method", method)
		r.Header.Set("Access-Control-Request-Headers", "authorization,content-type")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 204 || w.Header().Get("Access-Control-Allow-Origin") != "http://localhost:3000" {
			t.Fatalf("preflight failed: %d", w.Code)
		}
	}
	cases := []struct {
		method, path string
		body         any
		status       int
	}{
		{"GET", "/groups/not-a-uuid", nil, 404}, {"GET", "/groups/" + testID + "/unknown", nil, 404}, {"GET", "/groups/join", nil, 405},
		{"POST", "/groups", map[string]any{"name": "Shared", "display_name": "A", "session": sampleSession(), "owner_id": testUID}, 400},
		{"POST", "/groups", map[string]any{"name": "", "session": sampleSession()}, 400},
		{"POST", "/groups/join", map[string]any{"invite_token": "short", "display_name": "A"}, 400},
		{"POST", "/groups/" + testID + "/leave", map[string]any{"user_id": testUID}, 400},
		{"DELETE", "/groups/" + testID, map[string]any{"expected_revision": 0}, 400},
		{"PUT", "/groups/" + testID, map[string]any{"name": "Shared", "session": sampleSession(), "assignments": map[string][]string{"missing": {testUID}}, "expected_revision": 1}, 400},
		{"PUT", "/groups/" + testID, map[string]any{"name": "Shared", "session": sampleSession(), "assignments": map[string][]string{"activity-1": {"bad"}}, "expected_revision": 1}, 400},
		{"PUT", "/groups/" + testID, map[string]any{"name": "Shared", "session": sampleSession(), "assignments": map[string][]string{"activity-1": {testUID, testUID}}, "expected_revision": 1}, 400},
	}
	for _, tc := range cases {
		if w := request(h, token, tc.method, tc.path, tc.body); w.Code != tc.status {
			t.Fatalf("%s %s: %d %s", tc.method, tc.path, w.Code, w.Body)
		}
	}
	r := httptest.NewRequest("GET", "/groups", nil)
	r.Header.Set("Origin", "https://evil.invalid")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatal("group CORS bypass")
	}
}
func TestGroupsUpdateAndStorageErrors(t *testing.T) {
	body := map[string]any{"name": "Our afternoon", "session": sampleSession(), "assignments": map[string][]string{"activity-1": {testUID}}, "expected_revision": 7}
	for _, code := range []string{"", "PT400", "PT403", "PT404", "PT409", "PT410", "XX000"} {
		t.Run(code, func(t *testing.T) {
			h, token := newMock(t, func(r *http.Request) *http.Response {
				if strings.HasSuffix(r.URL.Path, "group_members") {
					return response([]GroupMember{}, 200)
				}
				var input struct {
					Payload map[string]any `json:"payload"`
				}
				_ = json.NewDecoder(r.Body).Decode(&input)
				if input.Payload["expected_revision"] != float64(7) || input.Payload["action"] != "update" {
					t.Fatal("CAS lost", input)
				}
				if code != "" {
					return response(map[string]any{"code": code}, 400)
				}
				g := sampleGroup()
				g.Revision = 8
				return response(map[string]any{"group": g}, 200)
			})
			w := request(h, token, "PUT", "/groups/"+testID, body)
			expected := map[string]int{"": 200, "PT400": 400, "PT403": 403, "PT404": 404, "PT409": 409, "PT410": 428, "XX000": 503}[code]
			if w.Code != expected {
				t.Fatalf("status %d: %s", w.Code, w.Body)
			}
		})
	}
}
func TestGroupListUsesLightweightPagedSummaries(t *testing.T) {
	pages := 0
	h, token := newMock(t, func(r *http.Request) *http.Response {
		if r.URL.Path != "/rest/v1/group_sessions" || r.URL.Query().Get("limit") != "100" || strings.Contains(r.URL.Query().Get("select"), ",session,") {
			t.Fatal("list fetches full schedules", r.URL)
		}
		n := 100
		if pages == 1 {
			n = 1
		}
		rows := make([]GroupSummary, n)
		for i := range rows {
			rows[i] = GroupSummary{ID: testID, Name: "Group", Start: "14:00", End: "15:00"}
		}
		pages++
		return response(rows, 200)
	})
	w := request(h, token, "GET", "/groups", nil)
	var got struct {
		Groups []GroupSummary `json:"groups"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &got)
	if w.Code != 200 || pages != 2 || len(got.Groups) != 101 {
		t.Fatalf("list pagination failed: %d %d %d", w.Code, pages, len(got.Groups))
	}
}
func TestGroupJoinManagementAndDetails(t *testing.T) {
	g := sampleGroup()
	actions := []string{}
	h, token := newMock(t, func(r *http.Request) *http.Response {
		if r.URL.Path == "/rest/v1/social_profiles" {
			return response([]socialProfile{{UserID: testUID, Handle: "alex", DisplayName: "Alex"}}, 200)
		}
		if strings.HasSuffix(r.URL.Path, "group_members") {
			return response([]GroupMember{{UserID: testUID, DisplayName: "Alex"}}, 200)
		}
		if strings.HasSuffix(r.URL.Path, "group_sessions") {
			if r.URL.Query().Get("id") != "eq."+testID {
				t.Fatal("missing detail filter")
			}
			return response([]Group{g}, 200)
		}
		var input struct {
			Payload map[string]any `json:"payload"`
		}
		_ = json.NewDecoder(r.Body).Decode(&input)
		action := input.Payload["action"].(string)
		actions = append(actions, action)
		if action == "join" || action == "invite" {
			return response(map[string]any{"group": g}, 200)
		}
		return response(map[string]any{}, 200)
	})
	if w := request(h, token, "GET", "/groups/"+testID, nil); w.Code != 200 {
		t.Fatal(w.Body)
	}
	cases := []struct {
		method, path string
		body         any
	}{
		{"POST", "/groups/join", map[string]any{"invite_token": strings.Repeat("a", 43), "display_name": "Alex"}},
		{"POST", "/groups/" + testID + "/invite", map[string]any{"revoke": false}},
		{"POST", "/groups/" + testID + "/invite", map[string]any{"revoke": true}},
		{"POST", "/groups/" + testID + "/leave", map[string]any{}},
		{"DELETE", "/groups/" + testID, map[string]any{"expected_revision": 1}},
	}
	for _, tc := range cases {
		if w := request(h, token, tc.method, tc.path, tc.body); w.Code != 200 {
			t.Fatalf("%s: %d %s", tc.path, w.Code, w.Body)
		}
	}
	if strings.Join(actions, ",") != "join,invite,invite,leave,delete" {
		t.Fatal(actions)
	}
}

func TestGroupIdentityComesFromSocialProfile(t *testing.T) {
	for _, name := range []string{"Social Alex", "", "  "} {
		t.Run("name_"+name, func(t *testing.T) {
			expected := strings.TrimSpace(name)
			if expected == "" {
				expected = "alex.handle"
			}
			h, token := newMock(t, func(r *http.Request) *http.Response {
				if r.Header.Get("Authorization") == "" {
					t.Fatal("missing user JWT")
				}
				if r.URL.Path == "/rest/v1/social_profiles" {
					if r.URL.Query().Get("user_id") != "in.("+testUID+")" {
						t.Fatal("identity was not scoped to verified caller", r.URL)
					}
					return response([]socialProfile{{UserID: testUID, Handle: "alex.handle", DisplayName: name}}, 200)
				}
				if r.URL.Path != "/rest/v1/rpc/group_action" {
					t.Fatal("unexpected request", r.URL)
				}
				var body struct {
					Payload map[string]any `json:"payload"`
				}
				_ = json.NewDecoder(r.Body).Decode(&body)
				if body.Payload["display_name"] != expected {
					t.Fatal("client name used instead of social identity", body)
				}
				return response(map[string]any{}, 200)
			})
			for _, path := range []string{"/groups", "/groups/join"} {
				body := map[string]any{"name": "Friends", "session": sampleSession(), "display_name": "Forged name"}
				if path == "/groups/join" {
					body = map[string]any{"invite_token": strings.Repeat("a", 43), "display_name": "Forged name"}
				}
				w := request(h, token, "POST", path, body)
				if w.Code != 200 && w.Code != 201 {
					t.Fatalf("%d %s", w.Code, w.Body)
				}
			}
		})
	}
}

func TestGroupRequiresSocialProfileBeforeMembershipMutation(t *testing.T) {
	for _, storageStatus := range []int{200, 500} {
		h, token := newMock(t, func(r *http.Request) *http.Response {
			if r.URL.Path != "/rest/v1/social_profiles" {
				t.Fatal("membership changed before profile check", r.URL)
			}
			if storageStatus == 500 {
				return response(map[string]string{"code": "XX000"}, 500)
			}
			return response([]socialProfile{}, 200)
		})
		for _, path := range []string{"/groups", "/groups/join"} {
			body := map[string]any{"name": "Friends", "session": sampleSession()}
			if path == "/groups/join" {
				body = map[string]any{"invite_token": strings.Repeat("a", 43)}
			}
			w := request(h, token, "POST", path, body)
			if storageStatus == 200 && w.Code != 428 || storageStatus == 500 && w.Code != 503 {
				t.Fatalf("%d %s", w.Code, w.Body)
			}
		}
	}
}

func TestGroupMembersUseCurrentSocialNamesAndLegacyFallback(t *testing.T) {
	const other = "20000000-0000-4000-8000-000000000002"
	h, token := newMock(t, func(r *http.Request) *http.Response {
		switch r.URL.Path {
		case "/rest/v1/group_sessions":
			return response([]Group{sampleGroup()}, 200)
		case "/rest/v1/group_members":
			return response([]GroupMember{{UserID: testUID, DisplayName: "Old name"}, {UserID: other, DisplayName: "Legacy member"}}, 200)
		case "/rest/v1/social_profiles":
			return response([]socialProfile{{UserID: testUID, Handle: "new.handle"}}, 200)
		default:
			t.Fatal("unexpected request", r.URL)
			return nil
		}
	})
	w := request(h, token, "GET", "/groups/"+testID, nil)
	var group Group
	_ = json.Unmarshal(w.Body.Bytes(), &group)
	if w.Code != 200 || len(group.Members) != 2 || group.Members[0].DisplayName != "new.handle" || group.Members[1].DisplayName != "Legacy member" {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
}
