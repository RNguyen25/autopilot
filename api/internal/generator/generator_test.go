package generator

import (
	"context"
	"slices"
	"strings"
	"testing"
)

func TestFitDurationsFillsEveryBlock(t *testing.T) {
	weights := []int{10, 45, 15, 30, 20, 60, 5, 25, 40, 10, 15, 30}
	for total := 1; total <= 480; total++ {
		for n := 1; n <= len(weights) && n <= total; n++ {
			got := fitDurations(weights[:n], total)
			fiveMinuteSteps := total%5 == 0 && total/5 >= n
			sum := 0
			for _, duration := range got {
				if duration < 1 || (fiveMinuteSteps && duration%5 != 0) {
					t.Fatalf("fitDurations(%v, %d) = %v", weights[:n], total, got)
				}
				sum += duration
			}
			if len(got) != n || sum != total {
				t.Fatalf("fitDurations(%v, %d) = %v, sum %d", weights[:n], total, got, sum)
			}
		}
	}
}

func TestFitDurationsKeepsProportions(t *testing.T) {
	cases := []struct {
		weights []int
		total   int
		want    []int
	}{
		{[]int{10, 30, 45, 10}, 180, []int{20, 55, 85, 20}},
		{[]int{60, 60, 60}, 180, []int{60, 60, 60}},
		{[]int{0, -5, 1 << 40}, 30, []int{5, 5, 20}},
		{[]int{1, 1, 1}, 7, []int{3, 2, 2}},
	}
	for _, c := range cases {
		if got := fitDurations(c.weights, c.total); !slices.Equal(got, c.want) {
			t.Errorf("fitDurations(%v, %d) = %v, want %v", c.weights, c.total, got, c.want)
		}
	}
	if fitDurations(nil, 30) != nil || fitDurations([]int{1, 1, 1}, 2) != nil {
		t.Error("expected nil when the weights cannot fit")
	}
}

func TestLocalFillsEveryBlock(t *testing.T) {
	for minutes := 1; minutes <= 480; minutes++ {
		plan, err := Local{}.Generate(context.Background(), minutes, nil)
		if err != nil {
			t.Fatal(err)
		}
		if err := Validate(plan, minutes); err != nil {
			t.Fatalf("%d minutes: %v (%v)", minutes, err, plan)
		}
		if len(plan) > maxActivities {
			t.Fatalf("%d minutes: too many activities: %d", minutes, len(plan))
		}
	}
}

func TestValidateRejectsOversizedAndOverflowingPlans(t *testing.T) {
	items := make([]Activity, maxActivities+1)
	for i := range items {
		items[i] = Activity{"Read", "A few pages.", 1}
	}
	if err := Validate(items, len(items)); err == nil {
		t.Fatal("expected an error for too many activities")
	}
	maxInt := int(^uint(0) >> 1)
	if err := Validate([]Activity{{"Read", "A few pages.", maxInt}, {"Rest", "Take a break.", maxInt}, {"Walk", "A short walk.", 32}}, 30); err == nil {
		t.Fatal("expected an error for overflowing durations")
	}
}

func TestLocalThreeHourPlanReadsCleanly(t *testing.T) {
	plan, err := Local{}.Generate(context.Background(), 180, nil)
	if err != nil {
		t.Fatal(err)
	}
	if plan[0].Title != "Ease into it" || plan[len(plan)-1].Title != "Wind down" {
		t.Errorf("plan should open gently and wind down: %v", plan)
	}
	for _, item := range plan {
		if item.DurationMinutes%5 != 0 {
			t.Errorf("duration %d is not a 5-minute step", item.DurationMinutes)
		}
	}
}

func TestLocalSkipsExcludedTitles(t *testing.T) {
	var excluded []string
	for _, item := range catalog {
		if item.Title != "Read a few pages" {
			excluded = append(excluded, "  "+strings.ToUpper(item.Title)+" ")
		}
	}
	plan, err := Local{}.Generate(context.Background(), 180, excluded)
	if err != nil {
		t.Fatal(err)
	}
	if len(plan) != 1 || plan[0].Title != "Read a few pages" || plan[0].DurationMinutes != 180 {
		t.Errorf("unexpected plan %v", plan)
	}
	if _, err := (Local{}).Generate(context.Background(), 180, append(excluded, "read a few pages")); err == nil {
		t.Error("expected an error when every activity is vetoed")
	}
}

func TestLocalHonorsContext(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := (Local{}).Generate(ctx, 60, nil); err == nil {
		t.Error("expected an error for a canceled context")
	}
}

func TestFitPlanCleansDrafts(t *testing.T) {
	drafts := []Activity{
		{" Step  OUTSIDE ", "A walk.", 30},
		{"", "No title.", 30},
		{" Read a few pages ", " Pick up a novel. ", 60},
		{"Wind down", "  ", 30},
		{"Make a cozy drink", "Tea.", 60},
	}
	plan, err := fitPlan(drafts, 120, []string{"step outside."})
	want := []Activity{{"Read a few pages", "Pick up a novel.", 60}, {"Make a cozy drink", "Tea.", 60}}
	if err != nil || !slices.Equal(plan, want) {
		t.Errorf("fitPlan = %v, %v; want %v", plan, err, want)
	}
	if _, err := fitPlan(drafts[:2], 120, []string{"Step outside."}); err == nil {
		t.Error("expected an error when nothing usable remains")
	}
}

func TestInstructionsIncludeCatalog(t *testing.T) {
	for _, item := range catalog {
		if !strings.Contains(instructions, item.Title) {
			t.Errorf("instructions are missing %q", item.Title)
		}
	}
}

func TestActivityRange(t *testing.T) {
	cases := map[int][2]int{1: {1, 1}, 30: {1, 1}, 60: {1, 2}, 90: {2, 3}, 180: {3, 7}, 480: {8, 8}}
	for minutes, want := range cases {
		if low, high := activityRange(minutes); low != want[0] || high != want[1] {
			t.Errorf("activityRange(%d) = %d, %d; want %v", minutes, low, high, want)
		}
	}
}

func TestBuildInput(t *testing.T) {
	got := buildInput(180, []string{"  Read a few pages ", "read a FEW   pages", "Step outside", " "})
	for _, want := range []string{
		"Plan exactly 180 minutes with 3 to 7 activities.",
		`Vetoed activities (do not suggest these or close variants): "Read a few pages", "Step outside".`,
		"add up to exactly 180.",
	} {
		if !strings.Contains(got, want) {
			t.Errorf("input %q is missing %q", got, want)
		}
	}
	if got := buildInput(30, nil); !strings.Contains(got, "as 1 activity") || strings.Contains(got, "Vetoed") {
		t.Errorf("unexpected input %q", got)
	}
}
