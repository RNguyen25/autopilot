package accounts

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	socialPhotoBucket = "community-posts"
	socialPageSize    = 1000
	// 4 MB keeps a photo plus its post fields under Vercel's 4.5 MB request body cap.
	socialUploadLimit = 4 << 20
)

var socialHandlePattern = regexp.MustCompile(`^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$`)

type socialProfile struct {
	UserID      string `json:"user_id"`
	Handle      string `json:"handle"`
	DisplayName string `json:"display_name"`
}

type socialPhoto struct {
	URL    string `json:"url"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
}

type socialPhotoRecord struct {
	Path   string `json:"path"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
}

type socialPostRow struct {
	ID        string             `json:"id"`
	UserID    string             `json:"user_id"`
	Kind      string             `json:"kind"`
	Stage     string             `json:"stage"`
	Template  string             `json:"template"`
	Caption   string             `json:"caption"`
	Card      json.RawMessage    `json:"card"`
	Photo     *socialPhotoRecord `json:"photo"`
	CreatedAt time.Time          `json:"created_at"`
}

type socialCommentRow struct {
	ID        string    `json:"id"`
	PostID    string    `json:"post_id"`
	UserID    string    `json:"user_id"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"created_at"`
}

type socialFollowRow struct {
	FollowerID string    `json:"follower_id"`
	FolloweeID string    `json:"followee_id"`
	CreatedAt  time.Time `json:"created_at"`
}

type socialLikeRow struct {
	PostID string `json:"post_id"`
	UserID string `json:"user_id"`
}

type socialComment struct {
	ID        string        `json:"id"`
	PostID    string        `json:"post_id"`
	Body      string        `json:"body"`
	CreatedAt time.Time     `json:"created_at"`
	Author    socialProfile `json:"author"`
	Mine      bool          `json:"mine"`
	CanDelete bool          `json:"can_delete"`
}

type socialPost struct {
	ID            string          `json:"id"`
	Kind          string          `json:"kind"`
	Stage         string          `json:"stage"`
	Template      string          `json:"template"`
	Caption       string          `json:"caption"`
	Card          json.RawMessage `json:"card"`
	Photo         *socialPhoto    `json:"photo"`
	CreatedAt     time.Time       `json:"created_at"`
	Author        socialProfile   `json:"author"`
	Likes         int             `json:"likes"`
	Liked         bool            `json:"liked"`
	Mine          bool            `json:"mine"`
	Following     bool            `json:"following"`
	Comments      int             `json:"comments"`
	LatestComment *socialComment  `json:"latest_comment"`
}

type socialDraft struct {
	Kind     string          `json:"kind"`
	Stage    string          `json:"stage"`
	Template string          `json:"template"`
	Caption  string          `json:"caption"`
	Card     json.RawMessage `json:"card"`
}

type socialCard struct {
	Mode    string           `json:"mode"`
	Date    string           `json:"date"`
	Minutes int              `json:"minutes"`
	Total   int              `json:"total"`
	Done    int              `json:"done"`
	Items   []socialCardItem `json:"items"`
	Start   string           `json:"start,omitempty"`
	End     string           `json:"end,omitempty"`
	Blocks  int              `json:"blocks,omitempty"`
	Current string           `json:"current,omitempty"`
	Fit     *int             `json:"fit,omitempty"`
}

type socialCardItem struct {
	Title  string `json:"title"`
	Status string `json:"status"`
}

type socialProblem struct {
	status  int
	message string
}

func (e socialProblem) Error() string { return e.message }

func socialRoute(path string) (methods, id string, ok bool) {
	parts := strings.Split(strings.Trim(path, "/"), "/")
	switch {
	case path == "/social/me":
		return "GET, PUT, OPTIONS", "", true
	case path == "/social/suggestions":
		return "GET, OPTIONS", "", true
	case len(parts) == 3 && parts[0] == "social" && parts[1] == "profiles" && socialHandle(parts[2]):
		return "GET, OPTIONS", "", true
	case path == "/posts":
		return "GET, POST, OPTIONS", "", true
	case len(parts) == 2 && parts[0] == "posts" && validUUID(parts[1]):
		return "DELETE, OPTIONS", parts[1], true
	case len(parts) == 3 && parts[0] == "posts" && validUUID(parts[1]) && parts[2] == "like":
		return "PUT, DELETE, OPTIONS", parts[1], true
	case len(parts) == 3 && parts[0] == "posts" && validUUID(parts[1]) && parts[2] == "comments":
		return "GET, POST, OPTIONS", parts[1], true
	case len(parts) == 2 && parts[0] == "comments" && validUUID(parts[1]):
		return "DELETE, OPTIONS", parts[1], true
	case len(parts) == 2 && parts[0] == "follows" && validUUID(parts[1]):
		return "GET, PUT, DELETE, OPTIONS", parts[1], true
	default:
		return "", "", false
	}
}

func socialHandle(value string) bool {
	return socialHandlePattern.MatchString(value) && !strings.Contains(value, "..")
}

func socialFail(w http.ResponseWriter, err error) {
	var problem socialProblem
	if errors.As(err, &problem) {
		fail(w, problem.status, problem.message)
		return
	}
	fail(w, 503, "The community feed is temporarily unavailable. Try again.")
}

// socialRest forwards the verified user's JWT so Supabase RLS remains the owner
// boundary. It returns the exact row count when the caller asks for it.
func (h *handler) socialRest(ctx context.Context, token, method, path string, query url.Values, body any, prefer string, out any) (int, error) {
	var requestBody io.Reader
	if body != nil {
		data, err := json.Marshal(body)
		if err != nil {
			return 0, err
		}
		requestBody = bytes.NewReader(data)
	}
	endpoint := h.base + "/rest/v1/" + path
	if len(query) > 0 {
		endpoint += "?" + query.Encode()
	}
	request, err := http.NewRequestWithContext(ctx, method, endpoint, requestBody)
	if err != nil {
		return 0, err
	}
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("apikey", h.key)
	request.Header.Set("Accept", "application/json")
	if body != nil {
		request.Header.Set("Content-Type", "application/json")
	}
	if prefer != "" {
		request.Header.Set("Prefer", prefer)
	}
	response, err := h.client.Do(request)
	if err != nil {
		return 0, err
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		var upstream struct {
			Code string `json:"code"`
		}
		_ = json.NewDecoder(io.LimitReader(response.Body, 8192)).Decode(&upstream)
		switch upstream.Code {
		case "23505":
			return 0, socialProblem{409, "That handle is taken. Try another."}
		case "23503":
			return 0, socialProblem{404, "That account or post is unavailable."}
		case "PT400":
			return 0, socialProblem{400, "That community change is invalid."}
		case "PT404":
			return 0, socialProblem{404, "That post, comment or profile is unavailable."}
		case "42501":
			return 0, socialProblem{403, "You do not have permission to make that change."}
		case "PGRST202", "PGRST204", "PGRST205", "42P01", "42703":
			return 0, socialProblem{503, "Community storage needs a database update. Apply the latest Supabase migrations."}
		}
		if response.StatusCode == http.StatusConflict {
			return 0, socialProblem{409, "That handle is taken. Try another."}
		}
		return 0, errors.New("community data API unavailable")
	}
	if out != nil {
		if err := json.NewDecoder(io.LimitReader(response.Body, 8<<20)).Decode(out); err != nil {
			return 0, err
		}
	}
	if contentRange := response.Header.Get("Content-Range"); contentRange != "" {
		parts := strings.SplitN(contentRange, "/", 2)
		if len(parts) == 2 && parts[1] != "*" {
			if count, err := strconv.Atoi(parts[1]); err == nil {
				return count, nil
			}
		}
	}
	return 0, nil
}

func socialRows[T any](h *handler, ctx context.Context, token, table string, query url.Values) ([]T, error) {
	rows := make([]T, 0)
	for offset := 0; ; offset += socialPageSize {
		pageQuery := cloneValues(query)
		pageQuery.Set("limit", strconv.Itoa(socialPageSize))
		pageQuery.Set("offset", strconv.Itoa(offset))
		var page []T
		if _, err := h.socialRest(ctx, token, http.MethodGet, table, pageQuery, nil, "", &page); err != nil {
			return nil, err
		}
		rows = append(rows, page...)
		if len(page) < socialPageSize {
			return rows, nil
		}
	}
}

func cloneValues(values url.Values) url.Values {
	copy := make(url.Values, len(values))
	for key, items := range values {
		copy[key] = append([]string(nil), items...)
	}
	return copy
}

func inUUIDs(ids []string) string {
	unique := make([]string, 0, len(ids))
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		id = strings.ToLower(id)
		if validUUID(id) && !seen[id] {
			seen[id] = true
			unique = append(unique, id)
		}
	}
	return "in.(" + strings.Join(unique, ",") + ")"
}

func (h *handler) socialProfiles(ctx context.Context, token string, ids []string) (map[string]socialProfile, error) {
	ids = uniqueUUIDs(ids)
	profiles := make(map[string]socialProfile, len(ids))
	if len(ids) == 0 {
		return profiles, nil
	}
	query := url.Values{"select": {"user_id,handle,display_name"}, "user_id": {inUUIDs(ids)}, "limit": {strconv.Itoa(len(ids))}}
	var rows []socialProfile
	if _, err := h.socialRest(ctx, token, http.MethodGet, "social_profiles", query, nil, "", &rows); err != nil {
		return nil, err
	}
	for _, profile := range rows {
		profiles[strings.ToLower(profile.UserID)] = profile
	}
	return profiles, nil
}

func uniqueUUIDs(ids []string) []string {
	result := make([]string, 0, len(ids))
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		id = strings.ToLower(id)
		if validUUID(id) && !seen[id] {
			seen[id] = true
			result = append(result, id)
		}
	}
	return result
}

func (h *handler) social(w http.ResponseWriter, r *http.Request, token, uid, routeID string) {
	var err error
	switch {
	case r.URL.Path == "/social/me":
		h.socialMe(w, r, token, uid)
	case r.URL.Path == "/social/suggestions":
		h.socialSuggestions(w, r, token, uid)
	case strings.HasPrefix(r.URL.Path, "/social/profiles/"):
		h.socialProfileSummary(w, r, token, uid, strings.TrimPrefix(r.URL.Path, "/social/profiles/"))
	case r.URL.Path == "/posts":
		if r.Method == http.MethodGet {
			h.socialListPosts(w, r, token, uid)
		} else {
			h.socialCreatePost(w, r, token, uid)
		}
	case strings.HasPrefix(r.URL.Path, "/posts/") && strings.HasSuffix(r.URL.Path, "/like"):
		h.socialSetLike(w, r, token, uid, routeID)
	case strings.HasPrefix(r.URL.Path, "/posts/") && strings.HasSuffix(r.URL.Path, "/comments"):
		if r.Method == http.MethodGet {
			h.socialListComments(w, r, token, uid, routeID)
		} else {
			h.socialCreateComment(w, r, token, uid, routeID)
		}
	case strings.HasPrefix(r.URL.Path, "/posts/"):
		h.socialDeletePost(w, r, token, uid, routeID)
	case strings.HasPrefix(r.URL.Path, "/comments/"):
		h.socialDeleteComment(w, r, token, routeID)
	case strings.HasPrefix(r.URL.Path, "/follows/"):
		h.socialFollows(w, r, token, uid, routeID)
	default:
		err = socialProblem{404, "Endpoint not found."}
	}
	if err != nil {
		socialFail(w, err)
	}
}

func (h *handler) socialMe(w http.ResponseWriter, r *http.Request, token, uid string) {
	query := url.Values{"select": {"user_id,handle,display_name"}, "user_id": {"eq." + uid}, "limit": {"1"}}
	if r.Method == http.MethodGet {
		var rows []socialProfile
		if _, err := h.socialRest(r.Context(), token, http.MethodGet, "social_profiles", query, nil, "", &rows); err != nil {
			socialFail(w, err)
			return
		}
		var profile *socialProfile
		if len(rows) > 0 {
			profile = &rows[0]
		}
		write(w, http.StatusOK, map[string]any{"profile": profile})
		return
	}
	var input struct {
		Handle      string `json:"handle"`
		DisplayName string `json:"display_name"`
	}
	if !decode(w, r, &input) {
		return
	}
	input.Handle = strings.ToLower(strings.TrimSpace(input.Handle))
	input.DisplayName = strings.TrimSpace(input.DisplayName)
	if !socialHandle(input.Handle) || !validTitle(input.DisplayName, 0, 60) {
		fail(w, http.StatusBadRequest, "Use a handle of 3–24 lowercase letters, numbers, underscores or dots, and a display name up to 60 characters.")
		return
	}
	body := map[string]string{"user_id": uid, "handle": input.Handle, "display_name": input.DisplayName}
	query.Set("on_conflict", "user_id")
	var rows []socialProfile
	if _, err := h.socialRest(r.Context(), token, http.MethodPost, "social_profiles", query, body, "resolution=merge-duplicates,return=representation", &rows); err != nil {
		socialFail(w, err)
		return
	}
	if len(rows) == 0 {
		socialFail(w, errors.New("profile save returned no row"))
		return
	}
	write(w, http.StatusOK, map[string]any{"profile": rows[0]})
}

func (h *handler) socialListPosts(w http.ResponseWriter, r *http.Request, token, uid string) {
	query := r.URL.Query()
	limit := 12
	if raw := query.Get("limit"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 || parsed > 20 {
			fail(w, 400, "Choose a feed page size from 1 to 20.")
			return
		}
		limit = parsed
	}
	scope := query.Get("scope")
	if scope != "" && scope != "everyone" && scope != "following" {
		fail(w, 400, "Feed scope must be everyone or following.")
		return
	}
	filters := url.Values{"select": {"id,user_id,kind,stage,template,caption,card,photo,created_at"}, "order": {"created_at.desc,id.desc"}}
	if handle := query.Get("handle"); handle != "" {
		handle = strings.ToLower(handle)
		if !socialHandle(handle) {
			fail(w, 400, "That handle is invalid.")
			return
		}
		var ownerRows []socialProfile
		ownerQuery := url.Values{"select": {"user_id,handle,display_name"}, "handle": {"eq." + handle}, "limit": {"1"}}
		if _, err := h.socialRest(r.Context(), token, http.MethodGet, "social_profiles", ownerQuery, nil, "", &ownerRows); err != nil {
			socialFail(w, err)
			return
		}
		if len(ownerRows) == 0 {
			fail(w, 404, "No account uses that handle.")
			return
		}
		filters.Set("user_id", "eq."+ownerRows[0].UserID)
	}
	if scope == "following" {
		followIDs, err := h.socialFollowIDs(r.Context(), token, uid, "following")
		if err != nil {
			socialFail(w, err)
			return
		}
		followIDs = append(followIDs, uid)
		filters.Set("user_id", inUUIDs(followIDs))
	}
	before, beforeID := query.Get("before"), query.Get("before_id")
	if before != "" || beforeID != "" {
		parsed, err := time.Parse(time.RFC3339Nano, before)
		if err != nil || !validUUID(beforeID) {
			fail(w, 400, "Supply both a valid feed cursor time and id.")
			return
		}
		stamp := parsed.UTC().Format(time.RFC3339Nano)
		filters.Set("or", "(created_at.lt."+stamp+",and(created_at.eq."+stamp+",id.lt."+strings.ToLower(beforeID)+"))")
	}
	filters.Set("limit", strconv.Itoa(limit+1))
	var rows []socialPostRow
	if _, err := h.socialRest(r.Context(), token, http.MethodGet, "social_posts", filters, nil, "", &rows); err != nil {
		socialFail(w, err)
		return
	}
	hasMore := len(rows) > limit
	if hasMore {
		rows = rows[:limit]
	}
	posts, err := h.socialPostViews(r.Context(), token, uid, rows)
	if err != nil {
		socialFail(w, err)
		return
	}
	var next any
	if hasMore && len(rows) > 0 {
		last := rows[len(rows)-1]
		next = map[string]string{"before": last.CreatedAt.UTC().Format(time.RFC3339Nano), "before_id": last.ID}
	}
	write(w, 200, map[string]any{"posts": posts, "next": next})
}

func (h *handler) socialPostViews(ctx context.Context, token, uid string, rows []socialPostRow) ([]socialPost, error) {
	posts := make([]socialPost, 0, len(rows))
	if len(rows) == 0 {
		return posts, nil
	}
	profileIDs, authorIDs := make([]string, 0, len(rows)*2), make([]string, 0, len(rows))
	for _, row := range rows {
		profileIDs = append(profileIDs, row.UserID)
		authorIDs = append(authorIDs, row.UserID)
	}
	metrics, err := h.socialPostMetrics(ctx, token, uid, rows)
	if err != nil {
		return nil, err
	}
	for _, metric := range metrics {
		if metric.latest != nil {
			profileIDs = append(profileIDs, metric.latest.UserID)
		}
	}
	profiles, err := h.socialProfiles(ctx, token, profileIDs)
	if err != nil {
		return nil, err
	}
	followed := map[string]bool{}
	followRows, err := socialRows[socialFollowRow](h, ctx, token, "social_follows", url.Values{
		"select": {"follower_id,followee_id,created_at"}, "follower_id": {"eq." + uid}, "followee_id": {inUUIDs(authorIDs)},
	})
	if err != nil {
		return nil, err
	}
	for _, follow := range followRows {
		followed[strings.ToLower(follow.FolloweeID)] = true
	}
	for index, row := range rows {
		authorID := strings.ToLower(row.UserID)
		author, ok := profiles[authorID]
		if !ok {
			return nil, errors.New("social post has no profile")
		}
		var photo *socialPhoto
		if row.Photo != nil {
			url, err := h.socialSignedURL(ctx, token, row.Photo.Path)
			if err != nil {
				return nil, err
			}
			photo = &socialPhoto{URL: url, Width: row.Photo.Width, Height: row.Photo.Height}
		}
		var latestComment *socialComment
		if comment := metrics[index].latest; comment != nil {
			commentAuthor, found := profiles[strings.ToLower(comment.UserID)]
			if !found {
				return nil, errors.New("social comment has no profile")
			}
			latestComment = &socialComment{
				ID: comment.ID, PostID: comment.PostID, Body: comment.Body, CreatedAt: comment.CreatedAt,
				Author: commentAuthor, Mine: strings.EqualFold(comment.UserID, uid),
				CanDelete: strings.EqualFold(comment.UserID, uid) || strings.EqualFold(row.UserID, uid),
			}
		}
		posts = append(posts, socialPost{
			ID: row.ID, Kind: row.Kind, Stage: row.Stage, Template: row.Template, Caption: row.Caption,
			Card: row.Card, Photo: photo, CreatedAt: row.CreatedAt, Author: author,
			Likes: metrics[index].likes, Liked: metrics[index].liked, Mine: strings.EqualFold(row.UserID, uid),
			Following: followed[authorID], Comments: metrics[index].comments, LatestComment: latestComment,
		})
	}
	return posts, nil
}

type socialPostMetric struct {
	likes    int
	liked    bool
	comments int
	latest   *socialCommentRow
}

func (h *handler) socialPostMetrics(ctx context.Context, token, uid string, posts []socialPostRow) ([]socialPostMetric, error) {
	metrics := make([]socialPostMetric, len(posts))
	type indexedError struct {
		index int
		err   error
	}
	errorsFound := make(chan indexedError, len(posts))
	semaphore := make(chan struct{}, 6)
	var wait sync.WaitGroup
	for index, post := range posts {
		wait.Add(1)
		go func(index int, postID string) {
			defer wait.Done()
			select {
			case semaphore <- struct{}{}:
			case <-ctx.Done():
				errorsFound <- indexedError{index, ctx.Err()}
				return
			}
			defer func() { <-semaphore }()
			var likeRows []socialLikeRow
			likeCount, err := h.socialRest(ctx, token, http.MethodGet, "social_likes", url.Values{
				"select": {"post_id,user_id"}, "post_id": {"eq." + postID}, "limit": {"1"},
			}, nil, "count=exact", &likeRows)
			if err != nil {
				errorsFound <- indexedError{index, err}
				return
			}
			var mine []socialLikeRow
			if _, err := h.socialRest(ctx, token, http.MethodGet, "social_likes", url.Values{
				"select": {"post_id,user_id"}, "post_id": {"eq." + postID}, "user_id": {"eq." + uid}, "limit": {"1"},
			}, nil, "", &mine); err != nil {
				errorsFound <- indexedError{index, err}
				return
			}
			var latest []socialCommentRow
			commentCount, err := h.socialRest(ctx, token, http.MethodGet, "social_comments", url.Values{
				"select": {"id,post_id,user_id,body,created_at"}, "post_id": {"eq." + postID},
				"order": {"created_at.desc,id.desc"}, "limit": {"1"},
			}, nil, "count=exact", &latest)
			if err != nil {
				errorsFound <- indexedError{index, err}
				return
			}
			metrics[index] = socialPostMetric{likes: likeCount, liked: len(mine) != 0, comments: commentCount}
			if len(latest) != 0 {
				metrics[index].latest = &latest[0]
			}
		}(index, post.ID)
	}
	wait.Wait()
	close(errorsFound)
	for result := range errorsFound {
		if result.err != nil {
			return nil, result.err
		}
	}
	return metrics, nil
}

func (h *handler) socialMeExists(ctx context.Context, token, uid string) (bool, error) {
	query := url.Values{"select": {"user_id"}, "user_id": {"eq." + uid}, "limit": {"1"}}
	var rows []struct {
		UserID string `json:"user_id"`
	}
	if _, err := h.socialRest(ctx, token, http.MethodGet, "social_profiles", query, nil, "", &rows); err != nil {
		return false, err
	}
	return len(rows) > 0, nil
}

func (h *handler) socialFollowIDs(ctx context.Context, token, uid, direction string) ([]string, error) {
	query := url.Values{"select": {"follower_id,followee_id,created_at"}, "order": {"created_at.desc"}}
	if direction == "following" {
		query.Set("follower_id", "eq."+uid)
	} else {
		query.Set("followee_id", "eq."+uid)
	}
	rows, err := socialRows[socialFollowRow](h, ctx, token, "social_follows", query)
	if err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(rows))
	for _, row := range rows {
		if direction == "following" {
			ids = append(ids, row.FolloweeID)
		} else {
			ids = append(ids, row.FollowerID)
		}
	}
	return ids, nil
}

func (h *handler) socialSuggestions(w http.ResponseWriter, r *http.Request, token, uid string) {
	following, err := h.socialFollowIDs(r.Context(), token, uid, "following")
	if err != nil {
		socialFail(w, err)
		return
	}
	excluded := map[string]bool{strings.ToLower(uid): true}
	for _, id := range following {
		excluded[strings.ToLower(id)] = true
	}
	var recent []struct {
		UserID string `json:"user_id"`
	}
	query := url.Values{"select": {"user_id"}, "order": {"created_at.desc,id.desc"}, "limit": {"100"}}
	if _, err := h.socialRest(r.Context(), token, http.MethodGet, "social_posts", query, nil, "", &recent); err != nil {
		socialFail(w, err)
		return
	}
	ids := make([]string, 0, 5)
	seen := map[string]bool{}
	for _, row := range recent {
		id := strings.ToLower(row.UserID)
		if !excluded[id] && !seen[id] {
			seen[id] = true
			ids = append(ids, row.UserID)
			if len(ids) == 5 {
				break
			}
		}
	}
	profiles, err := h.socialProfiles(r.Context(), token, ids)
	if err != nil {
		socialFail(w, err)
		return
	}
	result := make([]map[string]any, 0, len(ids))
	for _, id := range ids {
		if profile, ok := profiles[strings.ToLower(id)]; ok {
			result = append(result, map[string]any{"user_id": profile.UserID, "handle": profile.Handle, "display_name": profile.DisplayName, "following": false})
		}
	}
	write(w, 200, map[string]any{"profiles": result})
}

func (h *handler) socialProfileSummary(w http.ResponseWriter, r *http.Request, token, uid, handle string) {
	handle = strings.ToLower(handle)
	if !socialHandle(handle) {
		fail(w, 400, "That handle is invalid.")
		return
	}
	query := url.Values{"select": {"user_id,handle,display_name"}, "handle": {"eq." + handle}, "limit": {"1"}}
	var profiles []socialProfile
	if _, err := h.socialRest(r.Context(), token, http.MethodGet, "social_profiles", query, nil, "", &profiles); err != nil {
		socialFail(w, err)
		return
	}
	if len(profiles) == 0 {
		fail(w, 404, "No account uses that handle.")
		return
	}
	profile := profiles[0]
	counts := make([]int, 3)
	queries := []struct{ table, column string }{{"social_follows", "followee_id"}, {"social_follows", "follower_id"}, {"social_posts", "user_id"}}
	for i, item := range queries {
		count, err := socialExactCount(h, r.Context(), token, item.table, item.column, profile.UserID)
		if err != nil {
			socialFail(w, err)
			return
		}
		counts[i] = count
	}
	followingIDs, err := h.socialFollowIDs(r.Context(), token, uid, "following")
	if err != nil {
		socialFail(w, err)
		return
	}
	isFollowing := false
	for _, id := range followingIDs {
		if strings.EqualFold(id, profile.UserID) {
			isFollowing = true
			break
		}
	}
	write(w, 200, map[string]any{
		"profile": profile, "followers": counts[0], "following": counts[1], "posts": counts[2],
		"is_following": isFollowing, "mine": strings.EqualFold(profile.UserID, uid),
	})
}

func validSocialDraft(draft socialDraft) (socialCard, error) {
	var card socialCard
	if !oneOf(draft.Kind, "block", "day") || !oneOf(draft.Stage, "planned", "progress", "complete") || !oneOf(draft.Template, "ticket", "poster", "checklist", "stamp") || len(draft.Caption) > 2200 || !json.Valid(draft.Card) {
		return card, socialProblem{400, "Supply a valid post and plan card."}
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(draft.Card, &fields) != nil {
		return card, socialProblem{400, "Supply a valid post and plan card."}
	}
	decoder := json.NewDecoder(bytes.NewReader(draft.Card))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&card) != nil || !oneOf(card.Mode, "lazy", "focus", "recovery", "social", "errands", "active") || card.Minutes < 15 || card.Minutes > 1440 || card.Total < 1 || card.Total > 640 || card.Done < 0 || card.Done > card.Total || len(card.Items) == 0 || len(card.Items) > 8 {
		return card, socialProblem{400, "Supply a valid post and plan card."}
	}
	if _, err := time.Parse("2006-01-02", card.Date); err != nil {
		return card, socialProblem{400, "Supply a valid post date."}
	}
	for _, item := range card.Items {
		if !validTitle(item.Title, 1, 120) || !oneOf(item.Status, "pending", "done", "skipped") {
			return card, socialProblem{400, "Supply valid activity titles and statuses."}
		}
	}
	if card.Fit != nil && (*card.Fit < 1 || *card.Fit > 5) {
		return card, socialProblem{400, "Fit rating must be from 1 to 5."}
	}
	if (fields["fit"] != nil && card.Fit == nil) || (fields["current"] != nil && card.Current == "") || (fields["blocks"] != nil && card.Blocks == 0) || (fields["start"] != nil && card.Start == "") || (fields["end"] != nil && card.End == "") {
		return card, socialProblem{400, "Supply valid optional post details."}
	}
	if card.Current != "" && !validTitle(card.Current, 1, 120) {
		return card, socialProblem{400, "The current activity title is invalid."}
	}
	if draft.Kind == "block" {
		if fields["start"] == nil || fields["end"] == nil || fields["blocks"] != nil {
			return card, socialProblem{400, "A block post needs start and end times, not a block count."}
		}
		start, startErr := time.Parse("15:04", card.Start)
		end, endErr := time.Parse("15:04", card.End)
		if startErr != nil || endErr != nil || end.Sub(start).Minutes() != float64(card.Minutes) {
			return card, socialProblem{400, "A block post needs valid start and end times."}
		}
	} else {
		if fields["blocks"] == nil || fields["start"] != nil || fields["end"] != nil || card.Blocks < 1 || card.Blocks > 20 {
			return card, socialProblem{400, "A day post needs between 1 and 20 blocks and no block times."}
		}
	}
	return card, nil
}

func (h *handler) socialCreatePost(w http.ResponseWriter, r *http.Request, token, uid string) {
	if ok, err := h.socialMeExists(r.Context(), token, uid); err != nil {
		socialFail(w, err)
		return
	} else if !ok {
		fail(w, 409, "Pick a handle before posting.")
		return
	}
	var draft socialDraft
	var file multipart.File
	var cleanup func()
	var err error
	contentType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if contentType == "multipart/form-data" {
		r.Body = http.MaxBytesReader(w, r.Body, socialUploadLimit+(256<<10))
		if err := r.ParseMultipartForm(1 << 20); err != nil {
			fail(w, 400, "Choose a valid post and photo.")
			return
		}
		if r.MultipartForm != nil {
			cleanup = func() { _ = r.MultipartForm.RemoveAll() }
		}
		defer func() {
			if cleanup != nil {
				cleanup()
			}
		}()
		postJSON := []byte(r.FormValue("post"))
		if len(postJSON) == 0 || len(postJSON) > 256<<10 {
			fail(w, 400, "Choose a valid post.")
			return
		}
		decoder := json.NewDecoder(bytes.NewReader(postJSON))
		decoder.DisallowUnknownFields()
		if decoder.Decode(&draft) != nil || decoder.Decode(new(any)) != io.EOF {
			fail(w, 400, "Choose a valid post.")
			return
		}
		var header *multipart.FileHeader
		file, header, err = r.FormFile("photo")
		if err != nil || header.Size < 1 || header.Size > socialUploadLimit {
			if file != nil {
				_ = file.Close()
			}
			fail(w, 400, "Choose a photo under 4 MB.")
			return
		}
		defer file.Close()
	} else {
		if !decode(w, r, &draft) {
			return
		}
	}
	_, err = validSocialDraft(draft)
	if err != nil {
		socialFail(w, err)
		return
	}
	draft.Caption = strings.TrimSpace(draft.Caption)
	var photo *socialPhotoRecord
	if file != nil {
		photo, err = h.socialUploadPhoto(r.Context(), token, uid, file)
		if err != nil {
			socialFail(w, err)
			return
		}
	}
	row := map[string]any{
		"user_id": uid, "kind": draft.Kind, "stage": draft.Stage, "template": draft.Template,
		"caption": draft.Caption, "card": draft.Card, "photo": photo,
	}
	query := url.Values{"select": {"id,user_id,kind,stage,template,caption,card,photo,created_at"}}
	var created []socialPostRow
	if _, err := h.socialRest(r.Context(), token, http.MethodPost, "social_posts", query, row, "return=representation", &created); err != nil {
		if photo != nil {
			_ = h.socialDeletePhoto(r.Context(), token, photo.Path)
		}
		socialFail(w, err)
		return
	}
	if len(created) != 1 {
		if photo != nil {
			_ = h.socialDeletePhoto(r.Context(), token, photo.Path)
		}
		socialFail(w, errors.New("post insert returned no row"))
		return
	}
	posts, err := h.socialPostViews(r.Context(), token, uid, created)
	if err != nil {
		// Do not leave a post behind if its private image cannot be viewed.
		deleteQuery := url.Values{"id": {"eq." + created[0].ID}, "user_id": {"eq." + uid}}
		_, _ = h.socialRest(r.Context(), token, http.MethodDelete, "social_posts", deleteQuery, nil, "", nil)
		if photo != nil {
			_ = h.socialDeletePhoto(r.Context(), token, photo.Path)
		}
		socialFail(w, err)
		return
	}
	if len(posts) != 1 {
		socialFail(w, errors.New("post view could not be built"))
		return
	}
	write(w, http.StatusCreated, posts[0])
}

func (h *handler) socialUploadPhoto(ctx context.Context, token, uid string, file multipart.File) (*socialPhotoRecord, error) {
	data, err := io.ReadAll(io.LimitReader(file, socialUploadLimit+1))
	if err != nil || len(data) == 0 || len(data) > socialUploadLimit {
		return nil, socialProblem{400, "Choose a photo under 4 MB."}
	}
	width, height, ok := jpegDimensions(data)
	if !ok {
		return nil, socialProblem{400, "Choose a JPEG photo. The browser prepares other image formats automatically."}
	}
	if width < 1 || height < 1 || width > 1440 || height > 1440 || int64(width)*int64(height) > 2_073_600 {
		return nil, socialProblem{400, "Photo dimensions must be 1440 pixels or less on each side."}
	}
	randomID, err := socialUUID()
	if err != nil {
		return nil, err
	}
	path := strings.ToLower(uid) + "/" + randomID + ".jpg"
	uploadURL := h.base + "/storage/v1/object/" + socialPhotoBucket + "/" + storagePath(path)
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, uploadURL, bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("apikey", h.key)
	request.Header.Set("Content-Type", "image/jpeg")
	request.Header.Set("x-upsert", "false")
	response, err := h.client.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return nil, errors.New("photo storage unavailable")
	}
	return &socialPhotoRecord{Path: path, Width: width, Height: height}, nil
}

func (h *handler) socialSignedURL(ctx context.Context, token, path string) (string, error) {
	if !validPhotoPath(path) {
		return "", errors.New("invalid stored photo path")
	}
	endpoint := h.base + "/storage/v1/object/sign/" + socialPhotoBucket + "/" + storagePath(path)
	body := bytes.NewBufferString(`{"expiresIn":3600}`)
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, body)
	if err != nil {
		return "", err
	}
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("apikey", h.key)
	request.Header.Set("Content-Type", "application/json")
	response, err := h.client.Do(request)
	if err != nil {
		return "", err
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return "", errors.New("private photo signing unavailable")
	}
	var result struct {
		SignedURL string `json:"signedURL"`
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 8192)).Decode(&result); err != nil || result.SignedURL == "" {
		return "", errors.New("private photo signing unavailable")
	}
	if strings.HasPrefix(result.SignedURL, "https://") || strings.HasPrefix(result.SignedURL, "http://") {
		return result.SignedURL, nil
	}
	if !strings.HasPrefix(result.SignedURL, "/") {
		return "", errors.New("invalid photo URL returned by storage")
	}
	if strings.HasPrefix(result.SignedURL, "/object/") {
		return h.base + "/storage/v1" + result.SignedURL, nil
	}
	return h.base + result.SignedURL, nil
}

func (h *handler) socialDeletePhoto(ctx context.Context, token, path string) error {
	if !validPhotoPath(path) {
		return errors.New("invalid stored photo path")
	}
	endpoint := h.base + "/storage/v1/object/" + socialPhotoBucket + "/" + storagePath(path)
	request, err := http.NewRequestWithContext(ctx, http.MethodDelete, endpoint, nil)
	if err != nil {
		return err
	}
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("apikey", h.key)
	response, err := h.client.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return errors.New("photo deletion unavailable")
	}
	return nil
}

func storagePath(path string) string {
	segments := strings.Split(path, "/")
	for i := range segments {
		segments[i] = url.PathEscape(segments[i])
	}
	return strings.Join(segments, "/")
}

func jpegDimensions(data []byte) (int, int, bool) {
	if len(data) < 4 || data[0] != 0xff || data[1] != 0xd8 {
		return 0, 0, false
	}
	for offset := 2; offset+4 <= len(data); {
		if data[offset] != 0xff {
			offset++
			continue
		}
		for offset < len(data) && data[offset] == 0xff {
			offset++
		}
		if offset >= len(data) {
			break
		}
		marker := data[offset]
		offset++
		if marker == 0xd9 || marker == 0xda {
			break
		}
		if marker == 0x01 || marker >= 0xd0 && marker <= 0xd7 {
			continue
		}
		if offset+2 > len(data) {
			break
		}
		segmentLength := int(data[offset])<<8 | int(data[offset+1])
		if segmentLength < 2 || offset+segmentLength > len(data) {
			break
		}
		if isJPEGStartOfFrame(marker) {
			if segmentLength < 7 {
				return 0, 0, false
			}
			height := int(data[offset+3])<<8 | int(data[offset+4])
			width := int(data[offset+5])<<8 | int(data[offset+6])
			return width, height, width > 0 && height > 0
		}
		offset += segmentLength
	}
	return 0, 0, false
}

func isJPEGStartOfFrame(marker byte) bool {
	switch marker {
	case 0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf:
		return true
	default:
		return false
	}
}

func validPhotoPath(path string) bool {
	parts := strings.Split(path, "/")
	if len(parts) != 2 || !validUUID(parts[0]) || !strings.HasSuffix(parts[1], ".jpg") {
		return false
	}
	return validUUID(strings.TrimSuffix(parts[1], ".jpg"))
}

func socialUUID() (string, error) {
	var value [16]byte
	if _, err := rand.Read(value[:]); err != nil {
		return "", err
	}
	value[6] = (value[6] & 0x0f) | 0x40
	value[8] = (value[8] & 0x3f) | 0x80
	encoded := hex.EncodeToString(value[:])
	return encoded[:8] + "-" + encoded[8:12] + "-" + encoded[12:16] + "-" + encoded[16:20] + "-" + encoded[20:], nil
}

func (h *handler) socialListComments(w http.ResponseWriter, r *http.Request, token, uid, postID string) {
	query := url.Values{"select": {"id,post_id,user_id,body,created_at"}, "post_id": {"eq." + postID}, "order": {"created_at.asc,id.asc"}, "limit": {"41"}}
	after, afterID := r.URL.Query().Get("after"), r.URL.Query().Get("after_id")
	if after != "" || afterID != "" {
		stamp, err := time.Parse(time.RFC3339Nano, after)
		if err != nil || !validUUID(afterID) {
			fail(w, 400, "Supply both a valid comment cursor time and id.")
			return
		}
		encoded := stamp.UTC().Format(time.RFC3339Nano)
		query.Set("or", "(created_at.gt."+encoded+",and(created_at.eq."+encoded+",id.gt."+strings.ToLower(afterID)+"))")
	}
	var rows []socialCommentRow
	if _, err := h.socialRest(r.Context(), token, http.MethodGet, "social_comments", query, nil, "", &rows); err != nil {
		socialFail(w, err)
		return
	}
	hasMore := len(rows) > 40
	if hasMore {
		rows = rows[:40]
	}
	profiles, err := h.socialProfiles(r.Context(), token, commentAuthorIDs(rows))
	if err != nil {
		socialFail(w, err)
		return
	}
	postOwner, err := h.socialPostOwner(r.Context(), token, postID)
	if err != nil {
		socialFail(w, err)
		return
	}
	comments := make([]socialComment, 0, len(rows))
	for _, row := range rows {
		author, ok := profiles[strings.ToLower(row.UserID)]
		if !ok {
			socialFail(w, errors.New("social comment has no profile"))
			return
		}
		comments = append(comments, socialComment{
			ID: row.ID, PostID: row.PostID, Body: row.Body, CreatedAt: row.CreatedAt, Author: author,
			Mine: strings.EqualFold(row.UserID, uid), CanDelete: strings.EqualFold(row.UserID, uid) || strings.EqualFold(postOwner, uid),
		})
	}
	var next any
	if hasMore && len(rows) > 0 {
		last := rows[len(rows)-1]
		next = map[string]string{"after": last.CreatedAt.UTC().Format(time.RFC3339Nano), "after_id": last.ID}
	}
	write(w, 200, map[string]any{"comments": comments, "next": next})
}

func commentAuthorIDs(rows []socialCommentRow) []string {
	ids := make([]string, 0, len(rows))
	for _, row := range rows {
		ids = append(ids, row.UserID)
	}
	return ids
}

func (h *handler) socialPostOwner(ctx context.Context, token, postID string) (string, error) {
	query := url.Values{"select": {"id,user_id"}, "id": {"eq." + postID}, "limit": {"1"}}
	var rows []struct {
		ID     string `json:"id"`
		UserID string `json:"user_id"`
	}
	if _, err := h.socialRest(ctx, token, http.MethodGet, "social_posts", query, nil, "", &rows); err != nil {
		return "", err
	}
	if len(rows) == 0 {
		return "", socialProblem{404, "Post not found."}
	}
	return rows[0].UserID, nil
}

func (h *handler) socialCreateComment(w http.ResponseWriter, r *http.Request, token, uid, postID string) {
	var input struct {
		Body string `json:"body"`
	}
	if !decode(w, r, &input) {
		return
	}
	input.Body = strings.TrimSpace(input.Body)
	if !validTitle(input.Body, 1, 1000) {
		fail(w, 400, "Write a comment of 1–1000 characters.")
		return
	}
	if ok, err := h.socialMeExists(r.Context(), token, uid); err != nil {
		socialFail(w, err)
		return
	} else if !ok {
		fail(w, 409, "Pick a handle before commenting.")
		return
	}
	if _, err := h.socialPostOwner(r.Context(), token, postID); err != nil {
		socialFail(w, err)
		return
	}
	query := url.Values{"select": {"id,post_id,user_id,body,created_at"}}
	var rows []socialCommentRow
	if _, err := h.socialRest(r.Context(), token, http.MethodPost, "social_comments", query, map[string]string{"post_id": postID, "user_id": uid, "body": input.Body}, "return=representation", &rows); err != nil {
		socialFail(w, err)
		return
	}
	if len(rows) != 1 {
		socialFail(w, errors.New("comment insert returned no row"))
		return
	}
	profiles, err := h.socialProfiles(r.Context(), token, []string{uid})
	if err != nil {
		socialFail(w, err)
		return
	}
	author, ok := profiles[strings.ToLower(uid)]
	if !ok {
		socialFail(w, errors.New("social comment has no profile"))
		return
	}
	write(w, http.StatusCreated, socialComment{ID: rows[0].ID, PostID: rows[0].PostID, Body: rows[0].Body, CreatedAt: rows[0].CreatedAt, Author: author, Mine: true, CanDelete: true})
}

func (h *handler) socialDeleteComment(w http.ResponseWriter, r *http.Request, token, commentID string) {
	query := url.Values{"id": {"eq." + commentID}, "select": {"id,post_id,user_id,body,created_at"}}
	var rows []socialCommentRow
	if _, err := h.socialRest(r.Context(), token, http.MethodDelete, "social_comments", query, nil, "return=representation", &rows); err != nil {
		socialFail(w, err)
		return
	}
	if len(rows) == 0 {
		fail(w, 404, "Comment not found, or it isn’t yours to delete.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func socialExactCount(h *handler, ctx context.Context, token, table, column, value string) (int, error) {
	query := url.Values{"select": {column}, column: {"eq." + value}, "limit": {"1"}}
	var rows []json.RawMessage
	count, err := h.socialRest(ctx, token, http.MethodGet, table, query, nil, "count=exact", &rows)
	if err != nil {
		return 0, err
	}
	return count, nil
}

func (h *handler) socialSetLike(w http.ResponseWriter, r *http.Request, token, uid, postID string) {
	if _, err := h.socialPostOwner(r.Context(), token, postID); err != nil {
		socialFail(w, err)
		return
	}
	if r.Method == http.MethodPut {
		query := url.Values{"on_conflict": {"post_id,user_id"}}
		if _, err := h.socialRest(r.Context(), token, http.MethodPost, "social_likes", query, map[string]string{"post_id": postID, "user_id": uid}, "resolution=ignore-duplicates,return=minimal", nil); err != nil {
			socialFail(w, err)
			return
		}
	} else {
		query := url.Values{"post_id": {"eq." + postID}, "user_id": {"eq." + uid}}
		if _, err := h.socialRest(r.Context(), token, http.MethodDelete, "social_likes", query, nil, "", nil); err != nil {
			socialFail(w, err)
			return
		}
	}
	count, err := socialExactCount(h, r.Context(), token, "social_likes", "post_id", postID)
	if err != nil {
		socialFail(w, err)
		return
	}
	write(w, 200, map[string]any{"likes": count, "liked": r.Method == http.MethodPut})
}

func (h *handler) socialDeletePost(w http.ResponseWriter, r *http.Request, token, uid, postID string) {
	query := url.Values{"id": {"eq." + postID}, "user_id": {"eq." + uid}, "select": {"id,user_id,photo"}, "limit": {"1"}}
	var rows []socialPostRow
	if _, err := h.socialRest(r.Context(), token, http.MethodGet, "social_posts", query, nil, "", &rows); err != nil {
		socialFail(w, err)
		return
	}
	if len(rows) == 0 {
		fail(w, 404, "Post not found.")
		return
	}
	query = url.Values{"id": {"eq." + postID}, "user_id": {"eq." + uid}, "select": {"id"}}
	var deleted []struct {
		ID string `json:"id"`
	}
	if _, err := h.socialRest(r.Context(), token, http.MethodDelete, "social_posts", query, nil, "return=representation", &deleted); err != nil {
		socialFail(w, err)
		return
	}
	if len(deleted) == 0 {
		fail(w, 404, "Post not found.")
		return
	}
	if rows[0].Photo != nil {
		// A failed object cleanup leaves only an unreferenced private file; the
		// user-facing post deletion has still completed successfully.
		_ = h.socialDeletePhoto(r.Context(), token, rows[0].Photo.Path)
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handler) socialFollows(w http.ResponseWriter, r *http.Request, token, uid, targetID string) {
	if r.Method == http.MethodGet {
		direction := r.URL.Query().Get("direction")
		if direction != "followers" && direction != "following" {
			fail(w, 400, "Choose followers or following.")
			return
		}
		query := url.Values{"select": {"follower_id,followee_id,created_at"}, "order": {"created_at.desc"}}
		if direction == "followers" {
			query.Set("followee_id", "eq."+targetID)
		} else {
			query.Set("follower_id", "eq."+targetID)
		}
		rows, err := socialRows[socialFollowRow](h, r.Context(), token, "social_follows", query)
		if err != nil {
			socialFail(w, err)
			return
		}
		ids := make([]string, 0, len(rows))
		for _, row := range rows {
			if direction == "followers" {
				ids = append(ids, row.FollowerID)
			} else {
				ids = append(ids, row.FolloweeID)
			}
		}
		profiles, err := h.socialProfiles(r.Context(), token, ids)
		if err != nil {
			socialFail(w, err)
			return
		}
		ownFollowing, err := h.socialFollowIDs(r.Context(), token, uid, "following")
		if err != nil {
			socialFail(w, err)
			return
		}
		following := make(map[string]bool, len(ownFollowing))
		for _, id := range ownFollowing {
			following[strings.ToLower(id)] = true
		}
		result := make([]map[string]any, 0, len(ids))
		for _, id := range ids {
			if profile, ok := profiles[strings.ToLower(id)]; ok {
				result = append(result, map[string]any{
					"user_id": profile.UserID, "handle": profile.Handle, "display_name": profile.DisplayName,
					"following": following[strings.ToLower(profile.UserID)],
				})
			}
		}
		write(w, 200, map[string]any{"profiles": result})
		return
	}
	if strings.EqualFold(targetID, uid) {
		fail(w, 400, "You can’t follow yourself.")
		return
	}
	if r.Method == http.MethodPut {
		if ok, err := h.socialMeExists(r.Context(), token, uid); err != nil {
			socialFail(w, err)
			return
		} else if !ok {
			fail(w, 409, "Pick a handle before following anyone.")
			return
		}
		profiles, err := h.socialProfiles(r.Context(), token, []string{targetID})
		if err != nil {
			socialFail(w, err)
			return
		}
		if _, ok := profiles[strings.ToLower(targetID)]; !ok {
			fail(w, 404, "That account has no handle yet.")
			return
		}
		query := url.Values{"on_conflict": {"follower_id,followee_id"}}
		if _, err := h.socialRest(r.Context(), token, http.MethodPost, "social_follows", query, map[string]string{"follower_id": uid, "followee_id": targetID}, "resolution=ignore-duplicates,return=minimal", nil); err != nil {
			socialFail(w, err)
			return
		}
	} else {
		query := url.Values{"follower_id": {"eq." + uid}, "followee_id": {"eq." + targetID}}
		if _, err := h.socialRest(r.Context(), token, http.MethodDelete, "social_follows", query, nil, "", nil); err != nil {
			socialFail(w, err)
			return
		}
	}
	followers, err := socialExactCount(h, r.Context(), token, "social_follows", "followee_id", targetID)
	if err != nil {
		socialFail(w, err)
		return
	}
	write(w, 200, map[string]any{"following": r.Method == http.MethodPut, "followers": followers})
}
