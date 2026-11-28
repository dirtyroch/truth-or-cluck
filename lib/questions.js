'use strict';
// Original question bank for Truth or Cluck. Every fact below is a true, widely documented fact written in our own words.
// Format: [category, 'text with ____', 'truth', ['other accepted spellings / equivalent answers'], ['house lies the coop can use']]
// "House lies" power the "Lie for me" button and pad the pick screen when few players are in the room.

const CATEGORIES = {
  texas: { label: 'Texas', icon: '🤠' },
  food: { label: 'Food', icon: '🍔' },
  bbq: { label: 'BBQ', icon: '🔥' },
  animals: { label: 'Animals', icon: '🦎' },
  history: { label: 'History', icon: '📜' },
  bible: { label: 'Bible', icon: '📖' },
  sports: { label: 'Sports', icon: '🏈' },
  world: { label: 'World', icon: '🌎' },
};

const RAW = [
  // ---------------- TEXAS ----------------
  ['texas', 'The Alamo started life as a Spanish mission named Mission San Antonio de ____.', 'Valero', [], ['Padua', 'Bexar', 'Cordova', 'Mesilla']],
  ['texas', 'Before joining the United States, Texas was its own country, the Republic of Texas, from 1836 until ____.', '1845', [], ['1850', '1839', '1861', '1848']],
  ['texas', 'Dr Pepper was invented in 1885 in the Texas city of ____.', 'Waco', [], ['Amarillo', 'Lubbock', 'Tyler', 'Abilene']],
  ['texas', 'The very first word spoken from the surface of the Moon began with the word "____."', 'Houston', [], ['Tranquility', 'Apollo', 'Texas', 'Eagle']],
  ['texas', 'The official state dish of Texas, named in 1977, is ____.', 'chili', ['chilli', 'chile', 'texas chili', 'bowl of red'], ['brisket', 'chicken-fried steak', 'tamales', 'barbecue ribs']],
  ['texas', 'The official state pepper of Texas is the ____.', 'jalapeño', ['jalapeno'], ['habanero', 'serrano', 'cayenne', 'ghost pepper']],
  ['texas', 'The state fruit of Texas is the Texas red ____.', 'grapefruit', ['grape fruit'], ['peach', 'pomegranate', 'orange', 'watermelon']],
  ['texas', 'In 2005, Texas named ____ its official state bread.', 'pan de campo', ['campfire bread'], ['kolache', 'cornbread', 'sourdough', 'Texas toast']],
  ['texas', 'The official state sport of Texas is ____.', 'rodeo', [], ['football', 'barrel racing', 'cattle roping', 'baseball']],
  ['texas', 'At the State Fair of Texas, the giant cowboy Big Tex stands about ____ feet tall.', '55', ['fifty five'], ['30', '72', '40', '100']],
  ['texas', 'No state has more counties than Texas, which has ____.', '254', [], ['150', '312', '99', '188']],
  ['texas', 'The Texas State Capitol in Austin is taller than the U.S. Capitol, rising about ____ feet.', '302', ['303'], ['250', '275', '411', '350']],
  ['texas', 'The famous King Ranch in South Texas is larger than the entire state of ____.', 'Rhode Island', ['rhode island'], ['Delaware Valley', 'Connecticut', 'Hawaii', 'Maine']],
  ['texas', 'When glare from the Astrodome roof made outfielders lose fly balls, the ____ were painted over, which killed the grass and led to AstroTurf.', 'skylights', ['roof panels', 'ceiling panels', 'windows', 'roof', 'skylight panels'], ['scoreboards', 'foul poles', 'light towers', 'warning tracks']],
  ['texas', 'San Antonio\'s River Walk stretches about ____ miles.', '15', ['fifteen'], ['4', '8', '30', '22']],
  ['texas', 'Whataburger opened in Corpus Christi in 1950, and its restaurants are known for their orange-and-white ____ roofs.', 'A-frame', ['a frame', 'aframe', 'triangle', 'triangular'], ['dome', 'barn-style', 'pagoda', 'sombrero']],
  ['texas', 'Blue Bell began in Brenham, Texas, in 1907 as a company that made only ____, not ice cream.', 'butter', [], ['cheese', 'buttermilk', 'yogurt', 'ice blocks']],
  ['texas', 'In 1932, the man behind Fritos bought the recipe in San Antonio for $____.', '100', [], ['25', '500', '1,000', '10']],
  ['texas', 'Most of Texas runs on its own electric grid, run by a group called ____.', 'ERCOT', [], ['TEXGRID', 'LoneStar Power', 'TXPA', 'TexPower']],
  ['texas', 'A small town in Lamb County, Texas, is named simply ____.', 'Earth', [], ['Mars', 'Sunshine', 'Planet', 'Moon']],
  ['texas', 'A real Texas town is named Cut and ____.', 'Shoot', ['shoot'], ['Run', 'Paste', 'Dry', 'Hide']],
  ['texas', 'The Texas town of Happy is nicknamed "The Town Without a ____."', 'Frown', [], ['Worry', 'Stoplight', 'Care', 'Clock']],
  ['texas', 'The official state cooking implement of Texas is the cast-iron ____.', 'Dutch oven', ['dutch oven'], ['skillet', 'griddle', 'kettle', 'smoker']],
  ['texas', 'The official state pie of Texas is ____ pie.', 'pecan', ['pecans'], ['apple', 'peach', 'pumpkin', 'buttermilk']],
  ['texas', 'In 1894, William Gebhardt of New Braunfels, Texas, created the first commercial ____.', 'chili powder', ['chilli powder', 'chile powder', 'chili spice'], ['hot sauce', 'barbecue rub', 'taco seasoning', 'salsa']],
  ['texas', 'Texas A&M\'s mascot is a collie named ____.', 'Reveille', [], ['Remington', 'Gunner', 'Maverick', 'Yeehaw']],
  ['texas', 'The Texas flag is nicknamed the "____ Star Flag."', 'Lone', ['lone star'], ['Bright', 'Single', 'Bluebonnet', 'Big']],

  // ---------------- BBQ ----------------
  ['bbq', 'Old-school Central Texas barbecue joints serve the meat on ____ paper instead of plates.', 'butcher', ['pink butcher', 'butchers'], ['wax', 'parchment', 'newspaper', 'napkin']],
  ['bbq', 'Central Texas pitmasters traditionally smoke their brisket over ____ wood.', 'post oak', ['postoak', 'oak'], ['mesquite', 'apple', 'hickory', 'pecan']],
  ['bbq', 'Brisket is cut from the ____ of the cow.', 'chest', ['breast', 'pectoral', 'lower chest', 'brisket section'], ['hip', 'shoulder', 'neck', 'belly']],
  ['bbq', 'Pitmasters call it "the stall" when a brisket\'s temperature stops climbing because of evaporative ____.', 'cooling', ['cool'], ['pressure', 'smoke', 'fat', 'humidity']],
  ['bbq', 'For decades, Kreuz Market in Lockhart refused to offer forks or ____.', 'barbecue sauce', ['bbq sauce', 'sauce', 'barbeque sauce', 'bar-b-que sauce'], ['napkins', 'sweet tea', 'plates', 'ketchup bottles']],
  ['bbq', 'The word "barbecue" is thought to come from a word used by the Taíno people for a wooden ____.', 'frame', ['grill', 'grate', 'rack', 'barbacoa'], ['pit', 'spear', 'plate', 'basket']],
  ['bbq', 'A whole beef brisket for Texas barbecue is two muscles, called the "point" and the "____."', 'flat', ['flat cut'], ['edge', 'bark', 'slab', 'plate']],
  ['bbq', 'The pink ring just under the crust of good smoked meat is called the smoke ____.', 'ring', ['smoke ring'], ['halo', 'band', 'line', 'blush']],
  ['bbq', 'The dark, crunchy outside crust on smoked brisket is called ____.', 'bark', [], ['crackle', 'rind', 'crust coat', 'char shell']],
  ['bbq', 'The huge beef short ribs that Texas barbecue joints sell are nicknamed ____ ribs.', 'dino', ['dinosaur', 'dino ribs'], ['caveman', 'cowboy', 'saddle', 'giant']],
  ['bbq', 'A thin, tangy sauce dabbed onto meat as it smokes is named after a cleaning tool: the ____.', 'mop', ['mop sauce', 'a mop'], ['broom', 'sponge', 'brush', 'squeegee']],
  ['bbq', 'Wrapping a brisket in foil or paper to power past the stall is nicknamed the Texas ____.', 'crutch', ['crutches'], ['jacket', 'sleeping bag', 'blanket', 'cradle']],

  // ---------------- FOOD ----------------
  ['food', 'Worcestershire sauce gets its savory kick from fermented ____.', 'anchovies', ['anchovy'], ['mushrooms', 'oysters', 'soybeans', 'clams']],
  ['food', 'In the 1830s, ketchup was sold as a medicine in the form of ____.', 'pills', ['pill', 'tomato pills'], ['syrup', 'lozenges', 'tonic', 'powders']],
  ['food', 'Archaeologists found honey in ancient Egyptian tombs that was still ____ after thousands of years.', 'edible', ['safe to eat', 'good', 'eatable', 'okay to eat', 'fine to eat'], ['golden', 'liquid', 'sweet', 'warm']],
  ['food', 'A pineapple plant takes about ____ to grow a single fruit.', 'two years', ['2 years', '24 months', '18 months', 'a couple of years', '2 yrs'], ['three weeks', 'six months', 'ten years', 'one summer']],
  ['food', 'Botanically speaking, a banana is a ____.', 'berry', ['berries'], ['nut', 'herb', 'vegetable', 'grass seed']],
  ['food', 'Peanuts are not true nuts. They are ____.', 'legumes', ['legume', 'beans', 'pulses'], ['roots', 'seeds of grass', 'berries', 'fungi']],
  ['food', 'Fortune cookies were popularized in ____, not in China.', 'California', ['san francisco', 'los angeles', 'calif'], ['Japan', 'Hawaii', 'New York', 'Hong Kong']],
  ['food', 'Doritos were first made at a restaurant inside ____ from leftover tortillas.', 'Disneyland', ['disney land', 'disney'], ['Knott\'s Berry Farm', 'Six Flags', 'a Texas State Fair', 'Sea World']],
  ['food', 'According to legend, potato chips were invented when a diner kept sending back his fries for being too ____.', 'thick', ['thick cut'], ['cold', 'soggy', 'salty', 'greasy']],
  ['food', 'At age 11, Frank Epperson invented the Popsicle by accident after leaving soda powder and water with a ____ in it outside overnight.', 'stirring stick', ['stick', 'wooden stick', 'stir stick', 'wood stick', 'stirrer'], ['metal spoon', 'candy cane', 'straw', 'paintbrush']],
  ['food', 'The ancient Egyptians made the first marshmallow treats from the sap of a ____ plant, which grows in marshes.', 'mallow', ['marshmallow', 'marsh mallow', 'marshmallow plant'], ['cattail', 'lily', 'reed', 'fern']],
  ['food', 'The co-inventor of the electric cotton candy machine, William Morrison, was a ____.', 'dentist', ['tooth doctor'], ['baker', 'carnival owner', 'chemist', 'plumber']],
  ['food', 'Hawaiian pizza was invented in the country of ____.', 'Canada', ['ontario'], ['Hawaii', 'Italy', 'Australia', 'Mexico']],
  ['food', 'The Caesar salad was invented in a restaurant in ____, Mexico, not in Rome.', 'Tijuana', [], ['Cancún', 'Juárez', 'Puebla', 'Acapulco']],
  ['food', 'Many people say the ice cream cone was popularized at the 1904 World\'s Fair in ____.', 'St. Louis', ['saint louis', 'st louis'], ['Chicago', 'Paris', 'Philadelphia', 'San Francisco']],
  ['food', 'The pecan is the only major tree nut that is native to ____.', 'North America', ['america', 'the united states', 'usa', 'the us', 'the americas'], ['Brazil', 'Greece', 'China', 'Africa']],
  ['food', 'The pretzel\'s twisted shape is said to imitate arms folded in ____.', 'prayer', ['praying'], ['a hug', 'a knot', 'a huddle', 'a wave']],
  ['food', 'LEGO comes from the Danish words "leg godt," which mean "play ____."', 'well', [], ['smart', 'together', 'fair', 'happy']],
  ['food', 'Play-Doh started out as a ____ cleaner.', 'wallpaper', ['wall paper', 'wallpaper cleaner'], ['oven', 'window', 'boot', 'dish soap']],
  ['food', 'Post-it Notes came from a failed attempt to make a super-strong ____.', 'glue', ['adhesive'], ['paper', 'ink', 'tape dispenser', 'magnet']],
  ['food', 'Velcro was inspired by ____ stuck to a dog\'s fur.', 'burrs', ['burr', 'burs', 'bur', 'burdock burrs'], ['thorns', 'pine needles', 'seeds of cotton', 'mud']],
  ['food', 'The Frisbee takes its name from a pie company, the Frisbie ____ Company of Connecticut.', 'Pie', ['baking'], ['Dough', 'Cookie', 'Pastry', 'Bread']],

  // ---------------- ANIMALS ----------------
  ['animals', 'A group of flamingos is called a ____.', 'flamboyance', ['flamboyants'], ['parade', 'fashion show', 'blush', 'pink-out']],
  ['animals', 'A group of ferrets is called a ____.', 'business', [], ['mischief', 'wiggle', 'noodle', 'gaggle']],
  ['animals', 'A group of pandas is called an ____.', 'embarrassment', [], ['avalanche', 'appetite', 'bamboo', 'ambush']],
  ['animals', 'A group of owls is called a ____.', 'parliament', [], ['library', 'midnight', 'hootenanny', 'senate']],
  ['animals', 'A group of jellyfish is called a ____.', 'smack', ['bloom', 'swarm'], ['wobble', 'jam', 'gelatin', 'jingle']],
  ['animals', 'A group of kangaroos is called a ____.', 'mob', ['troop', 'court'], ['bounce', 'crew', 'pogo', 'hop']],
  ['animals', 'A group of kittens is called a ____.', 'kindle', [], ['mitten', 'fluff', 'purrade', 'cuddle']],
  ['animals', 'Wombats are the only animals whose droppings come out shaped like ____.', 'cubes', ['cube', 'squares', 'blocks', 'dice'], ['spirals', 'donuts', 'stars', 'pyramids']],
  ['animals', 'A snail can sleep for as long as ____.', 'three years', ['3 years', '3 yrs', '36 months'], ['two days', 'ten minutes', 'one week', 'fifty years']],
  ['animals', 'An octopus has ____ hearts.', 'three', ['3'], ['two', 'five', 'eight', 'nine']],
  ['animals', 'Sea otters hold hands while sleeping so they don\'t ____.', 'drift apart', ['float apart', 'float away', 'drift away', 'get separated', 'separate'], ['get cold', 'get lonely', 'roll over', 'snore']],
  ['animals', 'The nine-banded armadillo, the kind found in Texas, nearly always gives birth to identical ____.', 'quadruplets', ['quads', 'four babies', 'four pups', 'quadruplet', 'four'], ['twins', 'triplets', 'octuplets', 'sextuplets']],
  ['animals', 'To scare off coyotes, the Texas horned lizard can squirt ____ from its eyes.', 'blood', [], ['venom', 'slime', 'water', 'ink']],
  ['animals', 'Koala fingerprints are so much like ours that they could be mistaken for those of ____.', 'humans', ['people', 'a human', 'a person', 'human'], ['monkeys', 'raccoons', 'pandas', 'sloths']],
  ['animals', 'A WWI carrier pigeon named Cher Ami was awarded France\'s ____ medal for delivering a message.', 'Croix de Guerre', ['croix de guerre', 'cross of war'], ['Legion of Honor', 'Purple Heart', 'Silver Wing', 'Bird of Valor']],
  ['animals', 'African elephants will run from the sound of angry ____.', 'bees', ['bee'], ['lions', 'thunder', 'mice', 'roosters']],
  ['animals', 'Butterflies taste things using their ____.', 'feet', ['foot', 'legs'], ['wings', 'antennae', 'eyes', 'bellies']],
  ['animals', 'A starfish has no ____.', 'brain', ['blood', 'brains'], ['bones', 'skin', 'stomach', 'mouth']],
  ['animals', 'A shrimp\'s heart is located in its ____.', 'head', [], ['tail', 'claw', 'belly', 'foot']],
  ['animals', 'A giraffe has ____ bones in its neck, the same number as a human.', 'seven', ['7'], ['twelve', 'twenty', 'three', 'forty']],
  ['animals', 'To propose, a male Adélie penguin gives his mate a ____.', 'pebble', ['stone', 'rock', 'small stone'], ['fish', 'feather', 'seashell', 'snowball']],
  ['animals', 'An owl cannot move its ____, so it has to turn its whole head instead.', 'eyes', ['eyeballs', 'eye'], ['wings', 'feet', 'beak', 'ears']],
  ['animals', 'A crocodile is unable to stick out its ____.', 'tongue', ['tongue out'], ['claws', 'teeth', 'tail', 'eyelids']],
  ['animals', 'Scientists have recorded rats making laughing sounds when they are ____.', 'tickled', ['tickled by people', 'being tickled'], ['fed cheese', 'swimming', 'in the dark', 'playing music']],
  ['animals', 'One thing hummingbirds can do that almost no other birds can is fly ____.', 'backward', ['backwards', 'in reverse'], ['upside down', 'in a spiral', 'in the rain', 'underwater']],
  ['animals', 'Dolphins sleep with only half of their ____ at a time.', 'brain', ['brains'], ['body', 'mouth', 'eyes closed', 'fins']],
  ['animals', 'The longest recorded flight of a chicken lasted ____ seconds.', '13', ['thirteen'], ['3', '47', '90', '120']],
  ['animals', 'Roosters crow at dawn thanks to a built-in body ____.', 'clock', ['internal clock', 'body clock'], ['alarm', 'thermometer', 'compass', 'calendar']],
  ['animals', 'Hens with white ____ usually lay white eggs.', 'earlobes', ['ear lobes', 'earlobe', 'ears'], ['feathers', 'feet', 'combs', 'beaks']],
  ['animals', 'Flamingos are pink because of the ____ they eat.', 'shrimp', ['algae', 'food', 'crustaceans', 'brine shrimp', 'diet'], ['berries', 'carrots', 'crabs', 'seaweed']],

  // ---------------- HISTORY ----------------
  ['history', 'The shortest war in history, between Britain and Zanzibar in 1896, lasted about ____ minutes.', '38', ['thirty eight', '40', '45'], ['3', '90', '120', '600']],
  ['history', 'In 1807, Napoleon was chased by a swarm of ____ during a hunting party.', 'rabbits', ['bunnies', 'rabbit'], ['geese', 'wild boars', 'bees', 'hounds']],
  ['history', 'John Quincy Adams kept a pet ____ in the White House, a gift from the Marquis de Lafayette.', 'alligator', ['gator', 'crocodile'], ['bear cub', 'monkey', 'peacock', 'tiger']],
  ['history', 'After being shot in 1912, Teddy Roosevelt still gave his speech for about ____ minutes.', '90', ['ninety', 'an hour and a half'], ['5', '20', '45', '150']],
  ['history', 'The first item ever scanned with a barcode, in 1974, was a pack of ____.', 'gum', ['chewing gum', 'juicy fruit', 'juicy fruit gum', 'wrigleys', 'wrigley gum', 'bubble gum'], ['peanuts', 'cereal', 'soup', 'light bulbs']],
  ['history', 'Captain James Cook named Hawaii the ____ Islands.', 'Sandwich', [], ['Pineapple', 'Paradise', 'Kingdom', 'Friendly']],
  ['history', 'Benjamin Franklin wrote that the ____ would have been a better national bird than the bald eagle.', 'turkey', ['turkeys'], ['owl', 'rooster', 'cardinal', 'pelican']],
  ['history', 'Before alarm clocks, English "knocker-uppers" woke workers by blowing ____ at their windows through a tube.', 'dried peas', ['peas', 'dry peas', 'pea', 'dried pea'], ['sand', 'water', 'rice', 'pebbles']],
  ['history', 'At the 1904 Olympic marathon, Fred Lorz was named winner until it was found out he had ridden part of the way in a ____.', 'car', ['automobile', 'auto'], ['wagon', 'train', 'canoe', 'bicycle']],
  ['history', 'The Wright brothers\' first powered flight lasted just ____ seconds.', '12', ['twelve'], ['3', '45', '90', '300']],
  ['history', 'The Pony Express only ran for about ____ months.', '18', ['eighteen', '1.5 years', 'year and a half'], ['3', '9', '60', '120']],
  ['history', 'Abraham Lincoln is a member of the National ____ Hall of Fame.', 'Wrestling', ['wrestler'], ['Debate', 'Rail Splitter', 'Log Cabin', 'Chess']],
  ['history', 'In hot summer weather, the Eiffel Tower can grow taller by up to about ____ inches.', '6', ['six'], ['1', '24', '40', '60']],
  ['history', 'The Statue of Liberty is green today but was shiny brown at first because it is made of ____.', 'copper', [], ['bronze', 'iron', 'granite', 'painted wood']],
  ['history', 'Teaching at Oxford University started before the ____ Empire rose to power in Mexico.', 'Aztec', ['aztecs'], ['Roman', 'Ottoman', 'Spanish', 'Mongol']],
  ['history', 'One popular theory says the "ten-gallon" hat got its name from the Spanish word "galón," meaning ____.', 'braid', ['ribbon', 'trim', 'braided trim', 'braided cord'], ['barrel', 'bucket', 'brim', 'giant']],
  ['history', 'Cleopatra lived closer in time to the ____ than to the building of the Great Pyramid.', 'Moon landing', ['moon landings', 'apollo 11', 'moon landing of 1969', 'first moon landing'], ['Roman Empire', 'Declaration of Independence', 'Trojan War', 'Black Death']],
  ['history', 'The Hundred Years\' War actually lasted ____ years.', '116', [], ['100', '87', '131', '200']],
  ['history', 'In 1932, the Australian military launched a campaign against ____ and mostly lost.', 'emus', ['emu'], ['kangaroos', 'wild camels', 'rabbits', 'crocodiles']],
  ['history', 'The football huddle is said to have been invented at ____ University, a school for the deaf, so rivals couldn\'t see their signs.', 'Gallaudet', [], ['Harvard', 'Georgetown', 'Yale', 'Ohio State']],
  ['history', 'The English word "quarantine" comes from an Italian phrase meaning ____ days.', 'forty', ['40'], ['seven', 'ten', 'thirty', 'ninety']],
  ['history', 'Dr. Seuss wrote Green Eggs and Ham on a bet, using only ____ different words.', '50', ['fifty'], ['10', '120', '236', '500']],
  ['history', 'The first computer "bug" was a real ____ stuck in a Harvard computer in 1947.', 'moth', ['a moth'], ['beetle', 'spider', 'cockroach', 'ant']],
  ['history', 'The Rubik\'s Cube was invented by Ernő Rubik, who taught ____.', 'architecture', ['design', 'interior design', 'architectural design', 'architect'], ['math', 'chemistry', 'music', 'woodworking']],

  // ---------------- BIBLE ----------------
  ['bible', 'To see Jesus over the crowd, Zacchaeus climbed a ____ tree.', 'sycamore', ['sycamore fig', 'sycamore-fig', 'sycamore tree', 'fig', 'fig tree'], ['palm', 'juniper', 'olive', 'cedar']],
  ['bible', 'In Acts, a young man named Eutychus fell asleep during Paul\'s long talk and tumbled out of a ____.', 'window', ['third story window', 'third-story window', 'a window'], ['hayloft', 'boat', 'tree', 'balcony']],
  ['bible', 'In Numbers, the prophet Balaam was scolded by his talking ____.', 'donkey', ['ass', 'donkeys', 'burro'], ['camel', 'ox', 'mule', 'horse']],
  ['bible', 'During a drought, the prophet Elijah was fed bread and meat each day by ____.', 'ravens', ['raven', 'birds', 'crows'], ['angels', 'a widow', 'doves', 'shepherds']],
  ['bible', 'The longest chapter in the Bible is Psalm ____.', '119', [], ['23', '91', '150', '37']],
  ['bible', 'Methuselah is the oldest person in the Bible, living ____ years.', '969', [], ['777', '1,000', '930', '912']],
  ['bible', 'Joseph\'s brothers sold him to traders for ____ pieces of silver.', 'twenty', ['20'], ['thirty', 'ten', 'forty', 'fifty']],
  ['bible', 'Moses was ____ years old when he died.', '120', [], ['80', '100', '150', '90']],
  ['bible', 'The book of Esther is famous for never once mentioning ____.', 'God', ['gods name', 'the name of god', 'gods'], ['Israel', 'prayer', 'Jerusalem', 'the king']],
  ['bible', 'After being shipwrecked, the apostle Paul washed ashore on the island of ____.', 'Malta', ['melita'], ['Crete', 'Cyprus', 'Patmos', 'Rhodes']],
  ['bible', 'The shortest verse in many English Bibles, John 11:35, says only, "Jesus ____."', 'wept', ['cried', 'wept.'], ['prayed', 'smiled', 'rose', 'slept']],
  ['bible', 'Before facing Goliath, David picked up ____ smooth stones from the brook.', 'five', ['5'], ['two', 'twelve', 'seven', 'ten']],
  ['bible', 'In Genesis, after the flood, Noah first sent out a raven and then a ____ to see if the waters had dried up.', 'dove', ['pigeon', 'a dove'], ['sparrow', 'eagle', 'swallow', 'hawk']],
  ['bible', 'Before following Jesus, the apostle Matthew was a ____.', 'tax collector', ['tax man', 'publican', 'taxman', 'tax gatherer'], ['fisherman', 'tentmaker', 'shepherd', 'carpenter']],
  ['bible', 'Jesus told Peter that before the rooster crowed, Peter would deny knowing him ____ times.', 'three', ['3', 'thrice'], ['seven', 'two', 'twelve', 'five']],
  ['bible', 'In Joshua, Rahab hid the two spies on her roof under stalks of ____.', 'flax', [], ['wheat', 'barley', 'straw', 'reeds']],
  ['bible', 'Gideon\'s 300 men surrounded the Midianite camp with trumpets and torches hidden inside ____.', 'jars', ['clay jars', 'pitchers', 'pots', 'clay pitchers', 'jar'], ['shields', 'baskets', 'sheepskins', 'helmets']],

  // ---------------- SPORTS ----------------
  ['sports', 'An Olympic gold medal is mostly made of ____.', 'silver', ['sterling silver'], ['bronze', 'brass', 'tin', 'solid gold']],
  ['sports', 'The very first basketball hoops were ____ baskets.', 'peach', ['peaches', 'peach baskets', 'a peach basket'], ['apple', 'fishing', 'laundry', 'bushel']],
  ['sports', 'James Naismith wrote ____ original rules for basketball.', '13', ['thirteen'], ['5', '27', '50', '9']],
  ['sports', 'Before moving to Texas in 1972, the Rangers baseball team were called the ____ Senators.', 'Washington', ['washington dc'], ['Dallas', 'Boston', 'Kansas City', 'Minnesota']],
  ['sports', 'San Antonio Spurs legend David Robinson was nicknamed "The ____" because he served in the Navy.', 'Admiral', [], ['Skipper', 'Commander', 'Sailor', 'Captain']],
  ['sports', 'Texas pitcher Nolan Ryan holds the record for the most no-hitters, with ____.', 'seven', ['7'], ['two', 'five', 'twelve', 'three']],
  ['sports', 'Babe Didrikson Zaharias of Beaumont, Texas, won Olympic gold in the 80-meter hurdles and the ____.', 'javelin', ['javelin throw'], ['long jump', 'shot put', 'high jump', 'discus']],
  ['sports', 'Tug of war was an official Olympic sport until the year ____.', '1920', [], ['1896', '1948', '1972', '1908']],
  ['sports', 'Table tennis was once sold under the name "____."', 'Gossima', ['whiff whaff', 'whiff-whaff'], ['Pong Pang', 'Zingo', 'Flip Flop', 'Table Slam']],
  ['sports', 'Every spring in England, daredevils chase a rolling wheel of Double ____ cheese down Cooper\'s Hill.', 'Gloucester', [], ['Cheddar', 'Wensleydale', 'Stilton', 'Cornish']],
  ['sports', 'To score in bull riding, a cowboy must stay on for ____ seconds.', '8', ['eight'], ['3', '12', '30', '60']],
  ['sports', 'A regulation baseball has ____ red stitches.', '108', [], ['64', '216', '250', '88']],
  ['sports', 'Lyricist Jack Norworth is said to have written "Take Me Out to the Ball Game" in minutes while riding a ____.', 'subway', ['train', 'subway train', 'subway car', 'new york subway', 'streetcar'], ['ferry', 'stagecoach', 'trolley bus', 'hot air balloon']],
  ['sports', 'In 1971, astronaut Alan Shepard hit golf balls on the ____.', 'Moon', ['the moon', 'lunar surface'], ['South Pole', 'space station', 'Texas plains', 'Mars rover']],
  ['sports', 'A volleyball team can touch the ball ____ times before sending it over the net.', 'three', ['3'], ['two', 'five', 'six', 'ten']],

  // ---------------- WORLD ----------------
  ['world', 'The Moon drifts away from Earth by about ____ centimeters each year.', '3.8', ['4', 'four', 'about four'], ['40', '0.1', '150', '12']],
  ['world', 'A day on Venus is longer than a Venus ____.', 'year', ['years'], ['month', 'week', 'season', 'night']],
  ['world', 'The first video ever uploaded to YouTube was titled "Me at the ____."', 'zoo', ['the zoo'], ['park', 'beach', 'mall', 'circus']],
  ['world', 'The world\'s shortest scheduled flight, lasting under two minutes, flies between two islands in ____.', 'Scotland', ['orkney', 'orkney islands', 'the orkney islands'], ['Hawaii', 'Greece', 'Norway', 'Fiji']],
  ['world', 'Canada has more ____ than any other country in the world.', 'lakes', ['lake'], ['moose', 'maple trees', 'hockey rinks', 'glaciers']],
  ['world', 'The country with the most time zones, counting its overseas territories, is ____.', 'France', [], ['Russia', 'China', 'United States', 'Australia']],
  ['world', 'From east to west, Australia is wider than the ____.', 'Moon', ['the moon', 'moons diameter'], ['Pacific Ocean', 'Sahara Desert', 'planet Mercury', 'Atlantic']],
  ['world', 'In Switzerland it is against the law to own only one ____, because they get lonely.', 'guinea pig', ['guinea pigs', 'guineapig'], ['goldfish', 'parrot', 'hamster', 'cat']],
  ['world', 'The Hawaiian alphabet has only ____ letters.', '13', ['thirteen'], ['5', '8', '20', '26']],
  ['world', 'The national animal of Scotland is the ____.', 'unicorn', ['unicorns'], ['Highland cow', 'golden eagle', 'red stag', 'lion']],
  ['world', 'The first email between two different computers was sent in 1971 by Ray Tomlinson, who also picked the ____ symbol for addresses.', '@', ['at', 'at sign', 'at symbol'], ['#', '&', '%', '~']],
  ['world', 'The Great Barrier Reef can be seen from ____.', 'space', ['outer space', 'orbit'], ['the Moon', 'airplanes only', 'a ship deck only', 'Asia']],
  ['world', 'The Sahara gets its name from the Arabic word for ____.', 'desert', ['deserts'], ['sand', 'fire', 'dust', 'empty']],
  ['world', 'Mount Everest is named after ____, a British surveyor.', 'George Everest', ['sir george everest', 'everest'], ['Edmund Hillary', 'Tenzing Norgay', 'James Cook', 'John Edmund']],
  ['world', 'Penguins live almost entirely in the ____ Hemisphere.', 'Southern', ['south', 'southern hemisphere'], ['Northern', 'Western', 'Eastern', 'Polar']],
];

const BANK = RAW.map(([cat, text, answer, alts, lies], i) => ({
  id: i + 1,
  cat,
  text,
  answer,
  alts,
  lies,
}));

function shuffle(a, rnd = Math.random) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/**
 * Choose `n` questions with category variety: never the same category twice in a row,
 * skip anything in `used` (a Set of ids) until the bank runs dry, optionally leave the Bible out.
 */
function pickQuestions(n, { bible = true, used = new Set(), rnd = Math.random } = {}) {
  let pool = BANK.filter(q => bible || q.cat !== 'bible');
  let fresh = pool.filter(q => !used.has(q.id));
  if (fresh.length < n) { used.clear(); fresh = pool; }
  fresh = shuffle(fresh, rnd);
  const out = [];
  while (out.length < n && fresh.length) {
    const last = out.length ? out[out.length - 1].cat : null;
    let k = fresh.findIndex(q => q.cat !== last);
    if (k < 0) k = 0;
    out.push(fresh.splice(k, 1)[0]);
  }
  out.forEach(q => used.add(q.id));
  return out;
}

module.exports = { BANK, CATEGORIES, pickQuestions };
