package accounts

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

type GroupMember struct {
	UserID      string `json:"user_id"`
	DisplayName string `json:"display_name"`
}
type Group struct {
	ID          string              `json:"id"`
	OwnerID     string              `json:"owner_id"`
	Name        string              `json:"name"`
	Session     json.RawMessage     `json:"session"`
	Assignments map[string][]string `json:"assignments"`
	Revision    int64               `json:"revision"`
	CreatedAt   time.Time           `json:"created_at"`
	UpdatedAt   time.Time           `json:"updated_at"`
	Members     []GroupMember       `json:"members,omitempty"`
}
type GroupSummary struct {
	ID        string    `json:"id"`
	OwnerID   string    `json:"owner_id"`
	Name      string    `json:"name"`
	Revision  int64     `json:"revision"`
	Start     string    `json:"start"`
	End       string    `json:"end"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

var (
	errGroupInvalid   = errors.New("invalid group change")
	errGroupForbidden = errors.New("group action forbidden")
	errGroupMissing   = errors.New("group or invite unavailable")
	errGroupProfile   = errors.New("group social profile required")
)

const groupProfileMessage = "Create your social profile before creating or joining a group. Your invitation will stay here."

const groupColumns = "id,owner_id,name,session,assignments,revision,created_at,updated_at"

func groupFail(w http.ResponseWriter, e error) {
	switch {
	case errors.Is(e, errGroupInvalid):
		fail(w, 400, "Invalid group change. Check the schedule and choose only current members for assignments.")
	case errors.Is(e, errGroupForbidden):
		fail(w, 403, "Only the group owner can manage invites or delete this group. Owners must delete their group instead of leaving.")
	case errors.Is(e, errGroupMissing):
		fail(w, 404, "Group or invitation unavailable. The link may have expired or been revoked, or you may no longer be a member.")
	case errors.Is(e, errGroupProfile):
		fail(w, http.StatusPreconditionRequired, groupProfileMessage)
	case errors.Is(e, errStorageSchema):
		fail(w, 503, "Group storage needs a Supabase database update. Your changes have not been saved.")
	default:
		storageFail(w, e)
	}
}
func (h *handler) groupMembers(r *http.Request, token string, g *Group) error {
	g.Members = []GroupMember{}
	if err := h.rest(r.Context(), token, "GET", "group_members", url.Values{"group_id": {"eq." + g.ID}, "select": {"user_id,display_name"}, "order": {"joined_at.asc,user_id.asc"}}, nil, "", &g.Members); err != nil {
		return err
	}
	ids := make([]string, 0, len(g.Members))
	for _, member := range g.Members {
		ids = append(ids, member.UserID)
	}
	profiles, err := h.socialProfiles(r.Context(), token, ids)
	if err != nil {
		return err
	}
	for i, member := range g.Members {
		if profile, ok := profiles[strings.ToLower(member.UserID)]; ok {
			g.Members[i].DisplayName = groupDisplayName(profile)
		}
	}
	return nil
}
func groupDisplayName(profile socialProfile) string {
	if name := strings.TrimSpace(profile.DisplayName); name != "" {
		return name
	}
	return profile.Handle
}
func (h *handler) groups(w http.ResponseWriter, r *http.Request, token, uid, id string) {
	if r.Method == "GET" {
		if id == "" {
			rows := []GroupSummary{}
			for offset := 0; ; offset += 100 {
				var page []GroupSummary
				e := h.rest(r.Context(), token, "GET", "group_sessions", url.Values{"select": {"id,owner_id,name,revision,created_at,updated_at,start:session->>start,end:session->>end"}, "order": {"updated_at.desc,id.asc"}, "limit": {"100"}, "offset": {strconv.Itoa(offset)}}, nil, "", &page)
				if e != nil {
					groupFail(w, e)
					return
				}
				rows = append(rows, page...)
				if len(page) < 100 {
					break
				}
			}
			write(w, 200, map[string]any{"groups": rows})
			return
		}
		rows := []Group{}
		q := url.Values{"select": {groupColumns}, "order": {"updated_at.desc,id.asc"}, "limit": {"200"}}
		if id != "" {
			q.Set("id", "eq."+id)
		}
		for offset := 0; ; offset += 200 {
			q.Set("offset", strconv.Itoa(offset))
			var page []Group
			if e := h.rest(r.Context(), token, "GET", "group_sessions", q, nil, "", &page); e != nil {
				groupFail(w, e)
				return
			}
			rows = append(rows, page...)
			if len(page) < 200 {
				break
			}
		}
		if len(rows) != 1 {
			groupFail(w, errGroupMissing)
			return
		}
		if e := h.groupMembers(r, token, &rows[0]); e != nil {
			groupFail(w, e)
			return
		}
		write(w, 200, rows[0])
		return
	}
	var input struct {
		Name             string              `json:"name"`
		DisplayName      string              `json:"display_name"`
		Session          json.RawMessage     `json:"session"`
		Assignments      map[string][]string `json:"assignments"`
		ExpectedRevision int64               `json:"expected_revision"`
		InviteToken      string              `json:"invite_token"`
		Revoke           bool                `json:"revoke"`
	}
	var raw map[string]json.RawMessage
	if !decode(w, r, &raw) {
		return
	}
	allowed := ""
	action := ""
	switch {
	case r.URL.Path == "/groups/join":
		action = "join"
		allowed = "invite_token display_name"
	case r.Method == "DELETE":
		action = "delete"
		allowed = "expected_revision"
	case strings.HasSuffix(r.URL.Path, "/leave"):
		action = "leave"
		allowed = ""
	case strings.HasSuffix(r.URL.Path, "/invite"):
		action = "invite"
		allowed = "revoke"
	case r.Method == "POST":
		action = "create"
		allowed = "name display_name session"
	case r.Method == "PUT":
		action = "update"
		allowed = "name session assignments expected_revision"
	}
	b, _ := json.Marshal(raw)
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields()
	if raw == nil || !onlyKeys(raw, allowed) || d.Decode(&input) != nil {
		fail(w, 400, "Send only supported group fields.")
		return
	}
	payload := map[string]any{"action": action}
	if id != "" {
		payload["id"] = id
	}
	if action == "join" {
		tokenBytes, e := base64.RawURLEncoding.DecodeString(input.InviteToken)
		if e != nil || len(tokenBytes) != 32 || len(input.InviteToken) != 43 {
			fail(w, 400, "Supply a valid invitation token.")
			return
		}
		payload["invite_token"] = input.InviteToken
	}
	if action == "create" || action == "update" {
		var s Session
		d := json.NewDecoder(bytes.NewReader(input.Session))
		d.DisallowUnknownFields()
		if !validTitle(input.Name, 1, 120) || !canonicalSessionJSON(input.Session) || d.Decode(&s) != nil || s.validate(s.ID) != nil {
			fail(w, 400, "Supply a group name and a valid, continuous schedule.")
			return
		}
		payload["name"] = input.Name
		payload["session"] = input.Session
		if action == "update" {
			if input.Assignments == nil || !validAssignments(input.Assignments, s.Items) {
				fail(w, 400, "Assign only valid member UUIDs to existing schedule blocks.")
				return
			}
			payload["assignments"] = input.Assignments
		}
	}
	if action == "update" || action == "delete" {
		if input.ExpectedRevision < 1 {
			fail(w, 400, "Supply the current positive expected_revision.")
			return
		}
		payload["expected_revision"] = input.ExpectedRevision
	}
	if action == "create" || action == "join" {
		// Resolve identity with the verified caller's JWT, never a supplied name.
		profiles, err := h.socialProfiles(r.Context(), token, []string{uid})
		if err != nil {
			socialFail(w, err)
			return
		}
		profile, ok := profiles[strings.ToLower(uid)]
		if !ok {
			fail(w, http.StatusPreconditionRequired, groupProfileMessage)
			return
		}
		payload["display_name"] = groupDisplayName(profile)
	}
	invite := ""
	if action == "create" || (action == "invite" && !input.Revoke) {
		secret := make([]byte, 32)
		if _, e := rand.Read(secret); e != nil {
			storageFail(w, e)
			return
		}
		invite = base64.RawURLEncoding.EncodeToString(secret)
		payload["invite_token"] = invite
	}
	if action == "invite" {
		payload["revoke"] = input.Revoke
	}
	var result struct {
		Group     *Group     `json:"group"`
		ExpiresAt *time.Time `json:"expires_at"`
	}
	if e := h.rest(r.Context(), token, "POST", "rpc/group_action", nil, map[string]any{"payload": payload}, "", &result); e != nil {
		groupFail(w, e)
		return
	}
	if result.Group != nil {
		if e := h.groupMembers(r, token, result.Group); e != nil {
			groupFail(w, e)
			return
		}
	}
	status := 200
	if action == "create" {
		status = 201
	}
	write(w, status, map[string]any{"group": result.Group, "invite_token": invite, "expires_at": result.ExpiresAt})
}
func validAssignments(assignments map[string][]string, items []Item) bool {
	blocks := map[string]bool{}
	for _, it := range items {
		blocks[it.ID] = true
	}
	for block, members := range assignments {
		if !blocks[block] || members == nil || len(members) > 100 {
			return false
		}
		seen := map[string]bool{}
		for _, member := range members {
			if !validUUID(member) || seen[strings.ToLower(member)] {
				return false
			}
			seen[strings.ToLower(member)] = true
		}
	}
	return true
}
