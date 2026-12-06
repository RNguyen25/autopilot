package plans

import (
	"errors"
	"sort"

	"autopilot/api/internal/generator"
)

var errRequired = errors.New("Required activities and locked times cannot fit this block. Adjust their durations or unlock an activity.")

// reserveRequired assigns whole, fixed-duration must-dos to free gaps before
// any provider call. Backtracking is bounded by at most four must-dos and 21
// gaps, and avoids a greedy placement incorrectly rejecting feasible blocks.
func reserveRequired(start, end int, locked []activity, required []generator.MustDo, excluded []string) ([]activity, error) {
	pending := make([]generator.MustDo, 0, len(required))
	for _, item := range required {
		for _, veto := range excluded {
			if generator.SameTitle(item.Title, veto) {
				return nil, errors.New("A must-do conflicts with a hard veto. Remove the veto or the must-do.")
			}
		}
		matched, conflicting := false, false
		for _, fixed := range locked {
			if !generator.SameTitle(item.Title, fixed.Title) {
				continue
			}
			a, _ := parseMinutes(fixed.StartTime)
			b, _ := parseMinutes(fixed.EndTime)
			if b-a == item.DurationMinutes {
				matched = true
			} else {
				conflicting = true
			}
		}
		if conflicting || matched && matchingLocks(locked, item.Title) != 1 {
			return nil, errors.New("A locked must-do must keep exactly the required title and duration. Adjust the must-do or unlock it.")
		}
		if matched {
			continue
		}
		pending = append(pending, item)
	}
	type gap struct{ start, capacity int }
	gaps := make([]gap, 0, len(locked)+1)
	cursor := start
	for _, item := range locked {
		a, _ := parseMinutes(item.StartTime)
		gaps = append(gaps, gap{cursor, a - cursor})
		cursor, _ = parseMinutes(item.EndTime)
	}
	gaps = append(gaps, gap{cursor, end - cursor})
	assignment := make([]int, len(pending))
	var assign func(int) bool
	assign = func(index int) bool {
		if index == len(pending) {
			return true
		}
		tried := map[int]bool{}
		for i := range gaps {
			capacity := gaps[i].capacity
			if capacity < pending[index].DurationMinutes || tried[capacity] {
				continue
			}
			tried[capacity] = true
			gaps[i].capacity -= pending[index].DurationMinutes
			assignment[index] = i
			if assign(index + 1) {
				return true
			}
			gaps[i].capacity = capacity
		}
		return false
	}
	if !assign(0) {
		return nil, errRequired
	}
	result := append([]activity(nil), locked...)
	assigned := make([][]generator.MustDo, len(gaps))
	for i, item := range pending {
		assigned[assignment[i]] = append(assigned[assignment[i]], item)
	}
	for i, items := range assigned {
		if len(items) == 0 {
			continue
		}
		// Spread required tasks evenly through each free gap so they do not
		// consume its opening minutes by default. The remaining provider plan
		// fills the open spans before, between, and after these fixed tasks.
		gap := gaps[i]
		slots := len(items) + 1
		padding, extra := gap.capacity/slots, gap.capacity%slots
		position := gap.start
		for index, item := range items {
			position += padding
			if index < extra {
				position++
			}
			result = append(result, activity{
				Title: item.Title, Description: "Complete this required activity.",
				StartTime: formatMinutes(position), EndTime: formatMinutes(position + item.DurationMinutes),
			})
			position += item.DurationMinutes
		}
	}
	sort.Slice(result, func(i, j int) bool { return result[i].StartTime < result[j].StartTime })
	return result, nil
}

func matchingLocks(locked []activity, title string) int {
	matches := 0
	for _, fixed := range locked {
		if generator.SameTitle(title, fixed.Title) {
			matches++
		}
	}
	return matches
}
