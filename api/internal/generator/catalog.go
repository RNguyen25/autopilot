package generator

// catalog is the default set of low-preparation Lazy activities. Other day
// types and explicit preferences use day_catalog.go.
// DurationMinutes is a typical length used as a relative weight, not a fixed
// duration. The local generator draws from the catalog directly, and the OpenAI
// prompt lists it as examples.
var catalog = []Activity{
	{"Ease into it", "Sit somewhere comfortable and take a few slow breaths.", 10},
	{"Make a cozy drink", "Prepare tea, coffee, or another drink you already have.", 10},
	{"Tidy one little corner", "Clear one small surface and put nearby items away.", 15},
	{"Step outside", "Walk around the block or sit outside for fresh air.", 20},
	{"Read a few pages", "Read a book or magazine you already have.", 30},
	{"Put on a playlist", "Listen to one album or a short playlist.", 30},
	{"Watch something comforting", "Watch one episode or a short video you know you enjoy.", 40},
	{"Stretch and reset", "Try a few gentle neck, shoulder, and leg stretches.", 15},
	{"Make a simple snack", "Assemble fruit, toast, yogurt, or another easy snack.", 15},
	{"Rest your eyes", "Lie down or sit quietly with your eyes closed.", 20},
	{"Doodle or daydream", "Sketch on scrap paper or sit and let your thoughts wander.", 15},
	{"Write a quick note", "Write a few lines in a notebook.", 10},
	{"Enjoy a screen break", "Set your phone aside and sit somewhere comfortable.", 15},
	{"Take care of one tiny task", "Handle one small household task, such as watering a plant.", 15},
	{"Wind down", "Dim a light, get comfortable, and listen quietly for a few minutes.", 10},
	{"Listen to a podcast", "Play a saved podcast episode while sitting or lying down.", 30},
	{"Browse a photo album", "Look through photos on your phone or in a printed album.", 20},
	{"Water houseplants", "Check your plants and water any dry soil.", 15},
	{"Sit by a window", "Take a seat near a window and look outside.", 15},
	{"Do a puzzle", "Work on a crossword, word search, or small jigsaw puzzle.", 30},
	{"Continue a craft", "Continue a knitting, crochet, or craft project already started.", 30},
	{"Fold a few clothes", "Fold a few clean clothes while listening to music.", 20},
	{"Wash a few dishes", "Wash the dishes in the sink, then stop.", 15},
	{"Care for your hands", "Apply hand cream and massage it into your hands.", 10},
	{"Take a warm shower", "Take a short shower and change into comfortable clothes.", 20},
	{"Make the bed", "Straighten the sheets and pillows.", 10},
	{"Browse a cookbook", "Look through recipes you might make another day.", 15},
	{"Sit with a pet", "Spend a few quiet minutes sitting with a pet.", 20},
	{"Listen to ambient sounds", "Play rain or ocean sounds from an app you already use.", 15},
}
