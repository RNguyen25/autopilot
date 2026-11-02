package generator

import (
	"context"
	"math/rand"
	"sort"
)

type catalogItem struct {
	Activity
	place  string // anywhere, home, or outside
	energy string
}

// Every demo choice is free and uses items already on hand, making all three
// budget choices usable without inventing local prices or paid bookings.
var dayCatalog = map[string][]catalogItem{
	"focus": {
		{Activity{"Choose one priority", "Pick one clear outcome and write the next step.", 10}, "anywhere", "low"},
		{Activity{"Work on one priority", "Silence distractions and work steadily on your chosen task.", 45}, "anywhere", "medium"},
		{Activity{"Read and take notes", "Read useful material and capture three key ideas.", 30}, "anywhere", "low"},
		{Activity{"Review your progress", "Check what is finished and outline your next step.", 15}, "anywhere", "low"},
		{Activity{"Take a movement break", "Stand up and gently stretch your shoulders and legs.", 10}, "anywhere", "low"},
		{Activity{"Practice a skill", "Use materials you have to practice one focused skill.", 30}, "anywhere", "medium"},
	},
	"recovery": {
		{Activity{"Rest without distractions", "Sit comfortably, put your phone aside, and rest quietly.", 25}, "anywhere", "low"},
		{Activity{"Breathe at your pace", "Let your breathing settle while sitting somewhere comfortable.", 10}, "anywhere", "low"},
		{Activity{"Loosen tense shoulders", "Try slow shoulder rolls and gentle seated stretches.", 15}, "anywhere", "low"},
		{Activity{"Listen to calming sounds", "Play quiet music or listen to sounds around you.", 25}, "anywhere", "low"},
		{Activity{"Take an easy stroll", "Walk slowly nearby and stop whenever you want.", 20}, "outside", "low"},
		{Activity{"Make a nourishing snack", "Assemble a simple snack from food you already have.", 20}, "home", "low"},
	},
	"social": {
		{Activity{"Call someone you miss", "Ask a friend if they are free for a call.", 25}, "anywhere", "low"},
		{Activity{"Send a thoughtful message", "Check in with someone and share a small update.", 10}, "anywhere", "low"},
		{Activity{"Share favorite stories", "Trade favorite memories with a friend by phone or in person.", 30}, "anywhere", "low"},
		{Activity{"Plan a simple catch-up", "Invite someone to a free, easy catch-up soon.", 15}, "anywhere", "low"},
		{Activity{"Walk with a friend", "Invite a nearby friend for a relaxed walk.", 30}, "outside", "medium"},
		{Activity{"Play a familiar game", "Invite someone to play a game you already own.", 30}, "home", "medium"},
	},
	"errands": {
		{Activity{"List essential errands", "Write down your essential tasks and choose a practical order.", 10}, "anywhere", "low"},
		{Activity{"Check opening hours", "Check the hours and requirements for your planned stops.", 10}, "anywhere", "low"},
		{Activity{"Clear an admin task", "Finish one pending form, call, or online administrative task.", 25}, "anywhere", "low"},
		{Activity{"Review upcoming deadlines", "Check upcoming due dates and note anything needing action.", 15}, "anywhere", "low"},
		{Activity{"Return a borrowed item", "Arrange a nearby handoff for something you need to return.", 25}, "outside", "medium"},
		{Activity{"Sort items for return", "Gather borrowed items or returns and check their requirements.", 20}, "home", "low"},
	},
	"active": {
		{Activity{"Warm up gently", "Move your joints slowly within a comfortable range.", 10}, "anywhere", "low"},
		{Activity{"Try gentle mobility", "Explore comfortable stretches and easy movements at your own pace.", 20}, "anywhere", "low"},
		{Activity{"Move to a playlist", "Put on music and move in a way you enjoy.", 25}, "anywhere", "medium"},
		{Activity{"Take a brisk walk", "Walk a familiar nearby route at a comfortable brisk pace.", 30}, "outside", "medium"},
		{Activity{"Try a bodyweight circuit", "Alternate comfortable squats, wall push-ups, and rests.", 25}, "anywhere", "high"},
		{Activity{"Cool down slowly", "Slow your movements and finish with gentle stretches.", 10}, "anywhere", "low"},
	},
}

func catalogFor(options PlanOptions) []catalogItem {
	if options.DayType != "lazy" {
		return dayCatalog[options.DayType]
	}
	items := make([]catalogItem, 0, len(catalog)+2)
	for _, item := range catalog {
		place := "home"
		if item.Title == "Step outside" {
			place = "outside"
		}
		items = append(items, catalogItem{item, place, "low"})
	}
	if options.Preferences.Place == "outside" {
		items = append(items,
			catalogItem{Activity{"Watch the clouds", "Find a nearby seat and quietly watch the sky.", 20}, "outside", "low"},
			catalogItem{Activity{"Notice the neighborhood", "Take an easy stroll and notice a few familiar details.", 20}, "outside", "low"})
	}
	return items
}

func (g Local) GenerateWithOptions(ctx context.Context, minutes int, excluded []string, options PlanOptions) ([]Activity, error) {
	options, err := NormalizeOptions(options)
	if err != nil {
		return nil, err
	}
	items := catalogFor(options)
	pool := make([]Activity, 0, len(items))
	energies := map[string]string{}
	for _, item := range items {
		if place := options.Preferences.Place; place != "" && place != "anywhere" && item.place != "anywhere" && item.place != place {
			continue
		}
		if options.Preferences.Energy == "low" && item.energy != "low" {
			continue
		}
		if options.Preferences.Energy == "medium" && item.energy == "high" {
			continue
		}
		pool = append(pool, item.Activity)
		energies[item.Title] = item.energy
	}
	favorite := titleSet(options.Personalization.FavoriteTitles)
	avoided := titleSet(options.Personalization.AvoidedTitles)
	return generateFromPool(ctx, minutes, excluded, pool, func(pool []Activity) {
		rand.Shuffle(len(pool), func(i, j int) { pool[i], pool[j] = pool[j], pool[i] })
		score := func(item Activity) int {
			n := 0
			if favorite[titleKey(item.Title)] {
				n += 4
			}
			if avoided[titleKey(item.Title)] {
				n -= 8
			}
			if options.Preferences.Energy != "" && energies[item.Title] == options.Preferences.Energy {
				n += 2
			}
			return n
		}
		sort.SliceStable(pool, func(i, j int) bool { return score(pool[i]) > score(pool[j]) })
	})
}
