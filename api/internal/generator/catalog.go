package generator

// catalog is the small set of Lazy-mode activities that grounds generation.
// DurationMinutes is a typical length used as a relative weight, not a fixed
// duration. The local generator draws from the catalog directly, and the OpenAI
// prompt lists it as examples.
var catalog = []Activity{
	{"Ease into it", "Take a breath, get comfortable, and choose one small intention.", 10},
	{"Make a cozy drink", "A small pause can make the whole block feel different.", 10},
	{"Tidy one little corner", "Pick one surface. Stop when the time is up.", 15},
	{"Step outside", "Fresh air and a short walk, at your own pace.", 20},
	{"Read a few pages", "Enjoy something that has nothing to do with a deadline.", 30},
	{"Put on a playlist", "Let a favorite album set the pace for a while.", 30},
	{"Watch something comforting", "Put on an episode of a familiar show; no new series required.", 40},
	{"Stretch and reset", "Move gently; there is nothing to accomplish here.", 15},
	{"Make a simple snack", "Something easy and satisfying, no big production.", 15},
	{"Rest your eyes", "Lie down with a gentle alarm set; dozing off is allowed.", 20},
	{"Doodle or daydream", "Let a pen wander on scrap paper with no goal in mind.", 15},
	{"Write a quick note", "Get a thought out of your head and onto a page.", 10},
	{"Enjoy a screen break", "Put your phone aside and let your mind wander.", 15},
	{"Take care of one tiny task", "Choose something you can finish without a big setup.", 15},
	{"Wind down", "Leave a few calm minutes before the rest of your day.", 10},
}
