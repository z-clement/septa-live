# Curbside: design

The design guidelines Curbside follows: what is settled. A change to the
page follows them, or changes them here first. Open work is in
[backlog.md](backlog.md).

Curbside is a focused web page and phone web app that shows riders the
current state of SEPTA's bus network.

## Shared with phldetours.fyi

phldetours.fyi takes on this design language too: it is ported there by
hand, and neither project imports the other's code. The foundations
and the marks for routes, stops and detours must therefore also work on
a page with no live data. Vehicles, arrivals and the age of the live
data belong to Curbside alone. Each app keeps its own name and logo.

## Principles

- **Original, complete and cohesive.** Nothing is copied from Transit or
  any other app (see CONTRIBUTING.md), and nothing looks generic or
  machine-made.
- **Calm and readable, with personality.** Easy on the eyes and
  readable at a glance. Its character comes from wayfinding, the signs
  of streets and transit (enamel street signs above all): calm, but not
  corporate or minimalist.
- **Unknowns look unknown** (the project's "never guess" rule): the page never
  fills a gap in the data with something that looks like data.

## Riders and where they use it

- **Riders** use it on a phone at a stop, on a phone anywhere else, and
  on a laptop or desktop.
- **First view:** with the rider's location, their nearby stops come
  first, and the map shows what is around them. Without a location, the
  map opens on the city's core, where most routes and detours are, and
  the whole network is a zoom out away: fitted on a phone, the whole
  network leaves the city a few dozen pixels wide.
- **Placeless:** no Philadelphia motifs or landmarks; the map and the
  data carry the place.

## Foundations

- **Type:** Barlow, a typeface in the road-sign tradition (SIL Open Font
  License).
- **Colour:** routes appear in SEPTA's colours (`routes.json` `color`,
  and `text_color` for their numbers). Curbside's own two colours have
  one meaning each:
  - **Spruce** (`#1E6A5A`) marks the rider and their stops, and nothing
    else. It stays clear of every route colour; blues are out, since the
    L1 and Regional Rail use them. In dark mode it is `#2F8571` behind
    white text and `#7CC7B2` as text.
  - **Magenta** (`#D500F9`, which no route uses) marks detours and
    closures, in both apps. A closure is magenta and ink barricade
    stripes, so it doesn't rely on colour alone.
  - **The page's neutrals** (ink, greys, the panels, hairlines, fields)
    carry half the warmth of the map's: an off-white, not a cream, so
    the cream reads as the map's own and the page has no golden cast.
- **Two edges:** in every list, marks and badges stand in one 44 px
  column at the sheet's edge, and what they name starts at one line 12 px
  past it. A diagram's line runs down the middle of the column. A hairline
  between two rows starts at the names' line; one between two groups runs
  the whole width.
- **Shape:** rounded corners, and a thin keyline inside every sign, like
  an enamel one's: a view's sign, route badges, vehicles and stop keys.
  What isn't a sign (a field, a button, the feed's age) has one edge.
  - **One solid plate on a screen:** the open view's sign (see A view's
    head). Signs in lists and the rider's stop in a list of stops are
    plates tinted with the accent, with no keyline, so a screen of several
    stops stays calm.
- **Themes:** light and dark, following the device's setting. Dark mode
  is a warm neutral near-black, not tinted blue; marks on the map get a
  cream outline that sets them off from it.
- **Base map:** Curbside's own style, over OpenFreeMap's vector tiles:
  cream land and white streets.
- **Lines:** at every zoom, metro and trolley lines are in their SEPTA
  colours, cased in the land colour, over the neutral web of bus routes
  (trackless trolleys included), so a line keeps its colour as the map
  zooms. The rail lines give the city its structure; 152 bus routes,
  almost all in SEPTA's near-black and red, would be a dark tangle. The
  accent never colours a line, since it would read as a route.
  - **A light line is cased in its own text colour** (G1's yellow in its
    near-black) in light mode, since a land-coloured casing would let it
    fade into the cream. In dark mode it is cased in the land colour like
    the rest.
  - **Lines drawn in front** (a route on view, an open stop's routes) are
    cased in cream in dark mode, like the map's marks: most bus routes
    are SEPTA's near-black and would vanish into the dark land.
  - **A shuttle bus** standing in for a rail line (D1_BUS, T_BUS,
    L1_OWL, ...) keeps that line's colour on its badge and its vehicles,
    but its line joins the neutral bus web: it is a bus on the streets,
    not the rail line.

## Name and icon

- **Curbside:** where a rider waits, where the signs stand. The page
  isn't SEPTA's, so its name leaves SEPTA's out (septa-live stays the
  project's name).
- **The icon is the map's stop key** on its own: a spruce plate, a
  white keyline and the stop's white square. The maskable icon is spruce
  to the edges, its key small enough for the safe circle.

## Layout

- **Phone:** the map above, and the list below in a sheet that drags up
  over the map. It follows the finger and settles at the nearest of
  three heights: a 118 px peek (the open view's head and the line under
  it, or the top of the list, the map nearly full), resting, and nearly full, just under
  the search button. A flick goes one height on its way. A tap on the
  handle switches between resting and nearly full (from the peek, to
  resting). In the list a drag up raises the sheet until it is nearly
  full, then scrolls; a drag down scrolls the list to its top, then
  takes the sheet down. A panel opened from the peek lifts it to resting.
- **Tablet in portrait** (600 px to 1023 px wide): the phone's sheet,
  480 px wide and centred over the map, so the map keeps the whole
  width; a side panel would leave it little wider than a phone.
- **Laptop and desktop** (1024 px and wider): the panel on the left, the
  map on the right.
  - **The panel grows with the window,** from 360 px to 440 px (30% of
    the width), so fewer names are cut short and the map stays the
    larger part.
  - **The panel's top holds search,** as a field always shown, so the
    map has no search button.
  - **Search stays open beside the map** while the rider pans it. A
    click on a vehicle or a stop's plate opens it and closes search, as
    a result picked in search does; Back then skips the search.
  - **The map shows more around what it frames:** the same fits as on a
    phone (a stop, a place, a vehicle and the rider's stop), with a
    maximum zoom about one level lower, so the neighbourhood shows.
  - **Keyboard:** everything is reached with Tab; `/` puts the cursor in
    search, and Esc closes the top panel, as its back chevron does.
    After either, a focus on what closed moves to what is now on top.
  - **Hover:** a pointer cursor over the map's capsules and stops, and a
    faint tint on the panel's rows under the mouse. The map has no
    tooltips: a click opens the panel.

## A view's head

What opens in the sheet (a route, a stop, a place, a vehicle, Detours now,
a detour's place) has the same head, which stays at the sheet's top while
the rows scroll under it.

- **A bar beside the sheet's handle:** a back chevron at the left, and at
  the right a × that returns to the overview, however many views deep,
  since a chain of backs can lead through views the rider has already
  left.
- **The chevron says where it goes:** the name of what the view was opened
  from ("Erie Av & Broad St"), "Near you" or "Overview". That isn't always
  the view under it: a stop picked in search returns to what was open
  before the search. It says "Back" where the name isn't known.
- **The sign under it is as wide as the rows,** with a white keyline: the
  view's mark in the badges' column and its name, in mixed case, at the
  names' edge. Its colour says what is open: the accent for a stop or a
  place, the route's own for a route or a vehicle, near-black for detours,
  in both modes, so their magenta stands out. A route whose colours can't
  be read has the neutral grey.
- **Its mark is the map's,** inverted so it shows on the colour: a stop's
  key, a key with another behind it for a place, a vehicle's capsule with
  its number in the route's colour. A detour's diamond or a closed stop's
  square is as on the map. A route's number stands large with no box: the
  sign is its badge.
- **What is saved has its star at the sign's end,** on a stop and a route.
- **One quiet line under it** holds the facts, at the names' edge.

## Near you

The routes near the rider, each once, its directions folded in.

- **Saved routes come first,** under their own label, in the order saved,
  then the rest of the routes near the rider. A saved route far from the
  rider is still listed, with its nearest stops' distances, so the rider
  sees what the walk would be, but the map doesn't move out to frame it.
- **The location is asked for only when the rider taps the offer** in
  the overview's sheet, since a prompt nobody asked for is often
  refused, and the browser keeps the refusal. Once allowed, later visits
  open on the routes near the rider.
- **Near you is every route with a stop within 400 m,** with no cap: the
  sheet scrolls. Ordered by the route's nearest stop, nearest first;
  routes with no live time follow the rest. With none within 400 m, the
  nearest 3 routes, so a rider between stops still sees where to walk;
  with none within 3 km, the list says there are no routes near the
  rider.
- **One fix, not a watch:** the location is taken when the list opens,
  and again when the rider taps their mark on the map. Between fixes the
  order stays put, so an item doesn't move under a finger as times
  change.
- **Each route is an item:** its badge, then one line per direction:
  a triangle for the way it runs (compass directions only, as in a
  route's view), the destination, the distance to that direction's
  nearest stop, and its next time. A direction's nearest stop can be
  far past 400 m (a one-way pair, a loop's end): it is listed with its
  real distance all the same, unless it is more than 1 km farther than
  the route's nearest direction: a route that passes the rider one way
  only lists that way. A tap on a time with a dot opens that
  vehicle; a tap anywhere else opens the item in place.
- **An opened item** shows the route's long name as SEPTA gives it, in
  grey, never rewritten; then for each direction the destination, the
  direction's name and its next three times, and a tinted row naming
  its nearest stop with its distance, which opens the stop panel. Its
  times take scheduled ones from the timetable by the stop panel's rules;
  a closed item has the live feed's only, as a timetable is a large file
  and a corner can have 30 routes. One
  item is open at a time; the others keep their place and shape. The
  map draws the opened route's line and fades the other routes' marks,
  and, when the rider or the route's stops are out of view, frames them
  together, never zooming in past where the rider has the map. Near
  you's frames keep room on every side of a stop for its plate.
- **The map marks each listed stop once:** the stop's square, a leader,
  and a plate holding the badges of the listed routes that stop there,
  up to 3, then "+2". A corner's stops share no letters, so marks don't
  collide as A to H keys did. A metro station is its own small mark in
  the line's colour. A leader runs away from the rider; where that
  plate would land on one already placed (the nearer, or the opened
  route's), it turns to the next free side, then goes out on a leader
  twice as long, and with none free, to the place it covers least. The
  sides are chosen again as the map zooms. Vehicles pass over plates and
  never move them, so a plate doesn't hop as a bus goes by.
- **Stop names are in mixed case**, which reads faster than capitals.
  Section labels (Saved, Near you) are small spaced capitals in
  the accent.
- **A route's badge is a rounded square** in the route's colour: it
  names a route, so it never takes a vehicle's shape.
- **Destinations are cut with an ellipsis** on a closed item, to keep it
  a line per direction; an opened item wraps them.
- **Stop names leave out SEPTA's suffix codes** (the letter codes FS,
  NS, MBFS and MBNS), which riders don't know. A midblock code becomes
  "(midblock)" after the name, since a corner stop and a midblock one
  often sit next to each other on a route. A number or place that tells
  stops apart ("- 1", "- Rt 18") stays. Two stops can still share a
  name; their distances, or their keys in search, tell them apart.
- **Distances are in feet, then miles:** to 10 ft under 1,000 ft, then
  to a tenth of a mile ("0.2 mi"). The straight-line distance is exact,
  where a walking time would be a guess.
- **A route with no live time** (the B1, not in the feed; any route at
  night) says "No live time" in grey in place of each time.
- **A closure shows twice:** a mark on the map where the detour data
  places it, and a line under each route's item it affects. When the data
  doesn't name the closed stop, that line says only that a stop nearby
  is closed.

## The map

- **A vehicle never looks like a stop.**
- **A vehicle is a capsule:** a level pill in its route's colour, with
  an enamel keyline, holding the route's number upright, cased like the
  other marks. When the feed gives a bearing, a nose on its rim points
  along it; without one, there is no nose. The capsule stays level, since
  a number turned with the heading reads sideways. A vehicle with no
  trip is a grey capsule with no number, since its route and mode aren't
  known. The capsule is the same for every mode.
- **Places are square:** a stop is a small square, and each of the
  rider's stops has a square key on a leader line.
- **Every stop is marked from zoom 15,** as a hollow square: white with
  a dark edge, dark with a cream one in dark mode. A tap opens its panel.
  It has no name on the map, since SEPTA names most stops after their
  corner, which the street names already say. The squares lie over the
  street names and under everything else. A route's view marks only its
  own stops, in the direction on view; an open vehicle's map marks only
  its trip's.
- **A tap picks what is under the finger,** the topmost first: a
  vehicle, the rider's ring, a stop's plate, a detour's mark, then a
  stop. With nothing under it, a tap picks the nearest within reach: a
  vehicle, then a detour's mark, then a stop.
- **The rider is a circle,** the one shape no other mark uses: an ink
  ring around a sheet-coloured centre, over a faint disc as wide as the
  fix's accuracy.
- **Detours in effect are marked:** a magenta diamond where a detour
  starts (a square turned like a warning sign, since it is a place) and
  a magenta-striped square for a closed stop.
- **An open panel's map marks only its own routes' detours:** the route
  on view's, the vehicle's route's, or those of every route at the stop or
  the place. An open detour's place is marked whatever is open under it.
- **A detour draws its lines** at street scale in the overview, and at
  every zoom once a route, a stop, a vehicle or its own place is open, as
  the vehicles are: its path is a solid
  magenta line, where the vehicles go; on a route's view, the stretch it
  skips stays in the line's own colour, faded and dashed, under the rest
  of the route, so a street the route still runs on stays solid. A
  stretch whose ends don't meet the route's line within 30 m stays solid
  rather than dashed on a guess.
- **A vehicle glides to each reported position** in under a second, then
  rests there. Sliding over the whole time between readings would show
  places the feed never reported; a short glide only takes the jolt out
  of the jump.
- **A position fades as it ages:** nearly every position is a few seconds
  old, so from 30 s the capsule, nose and edge are drawn paler over the
  land, a step more at 60 s and 90 s, and hollow from 2 minutes (see the
  vehicle panel). In steps, set at each poll, so a vehicle that has
  stopped reporting reads as less sure before it reads as lost. The
  vehicle panel's sign fades with it.
- **The feed's age is on the map:** a small plate at its top-left, where
  the notices go, with a spruce dot and the panels' words ("Updated 8 s
  ago"), ticking each second. Once the feed is 2 minutes old, when every
  vehicle in it is hollow, the dot turns hollow and the words ink. A view
  that gives an age of its own (a stop's, a place's, a vehicle's or a
  route's direction) leaves the plate out until then, since two ages from
  two feeds rarely agree. Beside the panel in the wide layout. A notice
  takes its place: with no vehicles to be had, an age would say there are.
- **Following a vehicle,** the map glides to keep it in view, so its
  movement has a frame of reference; the map's glide runs with the
  vehicle's, the same length and easing. With reduced motion both jump.
- **The map's buttons** stack at its bottom-right, above the
  credits, as plates of the search button's family: locate, always
  shown, and follow above it while a vehicle is open. Locate is an ink
  crosshair (a circle with four ticks); a tap centres the map on the
  rider (zooming in to street scale only from farther out), asking for
  the location first if the page has none, then on a fresh fix; the
  crosshair turns spruce while the map stays centred there. Follow is a
  ring with a dot, its plate ink while following.
- **The credits** are one line of small type at the map's foot, on the map
  itself, haloed as its names are: "SEPTA data, unofficial · OpenFreeMap
  © OpenMapTiles · OpenStreetMap", each but the first a link. They say the
  page isn't SEPTA's. At the first drag they fold into an ⓘ, as
  OpenStreetMap's attribution guidelines allow. A phone has no room for
  phldetours.fyi in the line, so its credit is under the ⓘ; a wider screen
  shows it from the start.

## The network overview

What the page shows without the rider's location.

- **Vehicles appear only at street scale:** about 500 at once would
  bury the map.
- **Only detours in effect now are marked:** their dates and daily hours
  cover this moment on the device's clock. One whose timing can't be read
  is left off.
- **Old detours say so:** once phldetours.fyi's data is more than an hour
  old, a notice under the map says "Detours were last updated 3 hours
  ago", in whole hours, then days. Newer than that, only the list of them
  gives their age (see Detours now): it publishes every 15 minutes.
- **Each detour is its mark** until the map is zoomed in; its magenta
  path appears at street scale, with the vehicles. A detour with no path
  is its mark alone.
- **The skipped stretch waits for a route's view:** the bus web is one
  neutral colour, and a skipped stretch shares its street with routes
  that still run there, so fading it would say the street lost service.
- **Marks at one place draw once:** one diamond for the detours and one
  striped square for the closures there. A tap on either says which
  routes they affect (see A detour's place).
- **Detour marks sit under the vehicles,** above the lines.
- **The sheet:** what is saved first (see Saved stops and routes), then a
  row for each thing to open.
  - **The rows are one kind,** so the sheet reads as one list: a mark in
    the badges' column, a name at the names' edge, a chevron, and a
    hairline between them, with no boxes. With nothing saved, each has a
    line under its name that says what it opens; once something is saved
    the rider knows, and the room goes to their times.
  - **"Routes near you",** marked with the locate button's crosshair on
    the accent, "Asks for your location" under it ("Try again", with
    nothing under it, when the location was unavailable). Once there is a
    location, the routes near the rider take its place.
  - **"Detours now",** marked with a large magenta diamond, opens the
    list of them (see Detours now). It says how many routes have any, and
    the line under its name is the map's key: the diamond "a detour", the
    magenta line "its streets", the striped square "a closed stop". It
    waits until both the routes and the detours are loaded.
  - **"All routes",** marked with three small badges, unfolds in place to
    every route as a plain badge, grouped by mode (metro, trolley,
    trackless trolley, bus) and in number order. It starts folded on a
    phone and a tablet, and unfolded on a wide screen, whose panel has
    the room; it then stays as the rider leaves it. The badges carry no
    detour mark: this list is for picking a route, and "Detours now" says
    which have one. A route with no shapes (a shuttle standing in for a
    rail line) has a faded badge, and still opens.

## Saved stops and routes

- **A star saves a stop or a route,** on the device only: an outline at
  the end of its sign, in the sign's ink, that fills once it is saved, and
  takes it out on another tap. Where the browser refuses to store
  anything, no star shows.
- **Saved ones come first** on the overview's sheet, in Near you and in
  search before anything is typed, stops before routes, each in the
  order saved. The order never follows the location, so each stays where
  the rider knows it.
- **A saved stop is opened out** on the overview's sheet, as Near you
  shows a route: its tinted sign, with the stop's key, its name and the
  way its routes run when they all run one way (which tells the two sides
  of a street apart); then a row for each of its two soonest routes, with
  the badge, where it goes and the next time, then "2 more routes". All of
  it opens the stop's panel.
  - **A route a detour takes past the stop comes before the soonest,**
    with the magenta diamond and "Not served", since the rider may be on
    the way to it.
  - **Routes with no time between them share one reason:** up to four
    badges, then "No live time".
- **Two saved stops show;** the rest fold behind a row, "3 more saved
  stops". On a wide screen they start unfolded.
- **One small label, "Saved", heads them** on the overview's sheet, over
  the stops and the routes both, with a hairline between the two.
- **The saved routes share one row** of badges under the stops, each
  opening its route's view, with neither a direction nor a time: a route
  has no one stop to give a time at until there is a location. Near you
  then lists them with their times under "Saved routes", and the row goes.
- **The sheet rests as high as the overview needs** when anything is
  saved, up to half the screen, and never lower than usual.
- **One SEPTA's data no longer has stays,** by the name it was saved
  under, in grey: "No longer in SEPTA's data", with "Remove". It is never
  matched to another stop or route, which would be a guess.
- **Before SEPTA's data is in,** the signs show the saved names, and
  the routes' badges have no colour.

## Detours now

The detours and closed stops in effect across the network, by route.

- **A panel of its own,** with an address. The
  line under its sign says how many routes are listed and, for data under
  an hour old, its age ("43 routes · Updated 4 min ago"); older data has
  its notice under the map.
- **One list in number order,** whatever the mode. A row is the route's
  badge and a count beside each mark the map has for it ("◆ 2 detours
  ▨ 3 closed stops"), with those the map can't place under them ("2 more
  not on the map"): the map alone would say there are none.
- **A row's two parts:** the badge opens the route, and the rest unfolds
  the row.
- **Unfolded, a row lists each of its detours and closed stops,** those on
  the map first: its mark; "Southbound detour" and its streets, or
  "Closed stop" and SEPTA's name for the place with the direction
  ("Broad & Erie, northbound"); its reason, hours and end; and at its foot
  "Show on the map", which opens its place, or "Not on the map". A tap on
  one unfolds SEPTA's words. A row's only one has them unfolded already.
- **Names SEPTA's schedules don't have** (SEPTA posts detours for "G" and
  "J") are a group at the end, "Not in SEPTA's schedules", in plain text:
  a badge would say they are routes the page knows, and matching one to a
  route would be a guess.
- **What opens from the list opens over it:** closing a route or a
  detour's place returns to the list as it was, with the same rows
  unfolded at the same place. A panel's ×, or a pick in search, closes the
  list too.

## A detour's place

What a tap on a diamond or a striped square opens: every detour that
starts at that place and every stop closed there, by route.

- **It opens over everything,** whatever is open: a route, a stop, a
  vehicle or the list. The chevron and Back return to that, with the map
  as it was; the × closes it all. A vehicle or a stop's plate tapped on
  the map takes the panel's place, and closing that returns to it.
- **Its sign** holds the tapped mark and SEPTA's name for the place ("5th
  St & Market"), or "Detour" or "Closed stop", smaller, when there is none.
  The line under it counts the routes: "2 routes detour from here · Stop
  closed on 1 route".
- **One list in number order:** each route's badge, which opens the route,
  beside its detours and closed stops there, worded as in Detours now.
  SEPTA's words are behind a tap; the first has them unfolded, which shows
  that the others have them too.
- **The open mark is drawn large,** at every zoom and over the other
  marks, with its detours' streets. A ring around it would read as the
  rider, the map's one circle. The map frames the mark with the whole of
  those streets, or a closed stop alone at street scale.
- **Where marks crowd,** a tap takes what is under the finger, the top one
  first: a vehicle, the rider's ring, a stop's plate, a detour's mark.
  With none under it, it takes the nearest vehicle within a finger's
  width, then the nearest detour's mark.
- **Once nothing there is in effect,** such as from an old link, it says
  so: "No detour or closed stop is in effect here right now."

## A route's view

- **The way in** is search (see Search), a badge on the overview or on a
  detour, or a row of a stop's panel. The route is in the address, so a
  link opens it and Back closes it. Its back chevron returns to what it
  was opened from in one step, past any directions picked since.
- **Opening a route fits the map to it;** closing it with its chevron
  leaves the map where it is. The sheet rests at half the screen, which its
  stops nearly always fill, so the map is fitted once, before they load.
- **The map draws the whole route:** both directions' lines, since they
  mostly share streets, and the route's vehicles at every zoom: a route
  has a handful, where the whole network's would bury the map. Other
  metro and trolley lines stay faint behind it, for the city's
  structure; other bus routes, and other routes' vehicles and detours,
  are left off.
- **The direction on view leads:** once a direction is picked, the other
  steps back to 60% over the land, stronger than a rare variant so it
  doesn't read as one. Its line keeps its width but loses its casing and
  goes under the direction on view, which covers it where both share a
  street. Its vehicles are paler, opaque so no line shows through, and go
  under the others where they overlap. A vehicle whose direction isn't
  known stays at full strength: paler would say it runs the other way.
- **A rare variant is thinner and faint:** a piece of the route with
  fewer than 5% of the trips of its direction's busiest (a depot run, a
  one-off branch) is drawn under the usual line, uncased, so it doesn't
  read as regular service. It isn't dashed: faded and dashed means a
  detour's skipped stretch.
- **A route with no shapes** says in words, under its sign, that SEPTA
  publishes no line or stops for it, and the map doesn't move.
- **A line in neither live feed** (the metro, the D1 and D2) says so in
  the same place: "SEPTA's live feeds don't include this line, so no
  times are shown." Its stops list with no times and no data age.
- **The sheet lists one direction,** with a switch: two plates side by
  side, each naming a direction by its destination with the direction
  under it; the one on view has a keyline (`direction_id` 0 is a
  different compass direction on each route). Opened from a stop's row,
  it lists that row's direction; opened from search or the routes list,
  it starts with the two destinations to pick from, since nothing says
  which way the rider is going. A triangle points the way a direction
  runs only when its name is one of the four compass ones (Northbound
  and the rest); "Inbound" or "Loop" gets none. A route with one direction lists it
  straight away. The direction is in the address with the route, so
  Back returns to the choice. The routes list gives way to the route's
  view while a route is open. A direction SEPTA lists no stops for says
  so in place of the diagram.
- **The sheet is a line diagram:** the direction's stops in order down a
  line in the route's colour, each a small square (places are square)
  with its name and its next time in this direction. In dark mode a colour
  that would sink into the sheet gives a line in the ink. Tapping a stop
  opens its own panel. The stop the rider came from is on a tinted plate
  with its key, whose place a vehicle standing there takes. The diagram
  opens at that stop, else at the stop nearest the rider, else at the
  first stop.
- **A stop's time** is "Now" when a vehicle is at the stop, rather than
  the next vehicle's time: the feed says it is stopped at that stop and
  its position, under 2 minutes old, is within 50 m of it (the feed
  alone sometimes names a stop kilometres off); "Not served" when no upcoming trip stops
  there, whether a detour bypasses it or the feed skips it on every
  trip; and "No live time" when the feed gives none. The next time is
  the soonest, live or scheduled (see Live times), so a stop that only
  a trip not yet started reaches shows that trip's scheduled time.
  The age of the data ("Updated 8 s ago") is the line under the route's
  sign. When new times can't be fetched the last ones stay until they
  are 2 minutes old, then are cleared.
- **Detours in effect come under the head,** above the direction switch and
  the diagram, one notice each in both directions, so one in the other
  direction or below the fold is still seen (see Detour notices).
- **A detour on the diagram** is a magenta branch beside the stretch it
  skips, which is faded and dashed with its stops hollow, as on the map.
  A row where the branch leaves names the streets it takes.
- **A vehicle at a stop sits on that stop's row,** beside its "Now", by
  the same rule (a stop a loop lists twice leaves it to the stretches).
  One stands between the line and the stop's name; more, as at a
  terminal, push the name along and never cover it.
- **A vehicle on the diagram is where the map shows it:** on the stretch
  between two stops nearest its reported position, or on a detour's
  branch when it is on the detour's path. The trip feed lags the
  position by up to two minutes, so the trip's next stop alone would
  draw some vehicles a stop behind. Stretches before the one leading to
  the trip's next stop are ruled out. Where no stretch clearly matches
  (where the route doubles back), the vehicle sits just before its
  trip's next stop; with neither, it is on the map only. So is a vehicle
  that hasn't started its trip: its next stop is the trip's first, and
  it isn't there.
- **A route with no live data** (L1, B1, D1 and D2 are in neither feed)
  says so in words under its name, and its diagram lists the stops with
  no times. The words differ from those for a route with no vehicles
  running and for live data that can't be reached.

## Search

- **Search waits behind a button,** not a field always on view, to save
  the phone's space for the map and the sheet. The button is
  a magnifier on a plate at the map's top-right, on every screen, panels
  included. A tap opens the field with the keyboard up.
- **Search finds routes and stops.** SEPTA names most stops after an
  intersection, so a street finds its stops. There is no address
  lookup: it would need a third-party service that sees every search.
- **Leaving search:** a back chevron beside the field closes it, as does
  Back, and × clears the text. What was open under it (a route, a
  panel) is still there; picking a result replaces it.
- **While the rider types, the sheet rises to the top,** with the field
  at its head and the results under it. The map is hidden: the keyboard
  leaves too little of it to use.
- **Before anything is typed:** the saved stops and routes, then every
  route as a badge grouped by mode, as in the overview's sheet. Searches
  are not kept.
- **Routes come first, then stops:** few routes match, and a typed
  number is almost always a route. A route ranks by its exact number,
  then a number that starts with what was typed, then the words of its
  name.
- **A stop result is a place:** the stops that name the same streets, in
  either order ("Broad St & Erie Av", "Erie Av & Broad St"), within 150 m
  of each other. Most shared names are the two sides of a street, which
  serve the same routes, so one row per stop would list near-identical
  pairs. What follows the streets ("- 2", "(midblock)") doesn't part a
  place: its sign keeps the full name. A place shows a square and its name, with the streets in the order
  the rider typed them; under them, the routes that stop there and its
  distance.
  Same-named places further apart stay separate rows. With the rider's
  location unknown, the distance is from City Hall ("21.0 mi from City
  Hall"), so same-named places in different towns can be told apart. A
  metro station named after its cross street alone ("Erie") stays its
  own row: it is near more than one corner naming that street.
- **Matching forgives spelling, not typos:** each typed word starts a
  word of the name, in any order; Ave, Avenue, Street, Road, Pike and
  Boulevard match SEPTA's Av, St, Rd, Pk and Blvd; "and" and "at" are
  ignored. A typo finds nothing rather than something wrong.
- **A long list is shown whole,** under a count ("149 places"), nearest
  first: to the rider when the location is known, else to City Hall.
- **Picking a place** centres the map on it at street scale with its
  stops keyed A, B and on, over the lines of the routes that stop there,
  drawn as the stop panel draws a stop's, and the sheet shows a sign for each: a plate
  tinted with the accent, holding the stop's key
  (the same letter as its label on the map, on a solid accent square),
  its name and its distance. Under it, one row per route and direction:
  the route's badge, the destination, the direction, and the next time
  and the one after it. A tap anywhere on the sign but a time with a dot
  opens the stop panel. The stops are keyed nearest the rider first, else
  by name. A place of one stop opens that stop's panel straight away. The
  place is in the address, so a link opens it and Back closes it. Its
  title names the streets in the order most of its stops do, not as
  typed: the address holds only the stops, so a link reads the same.

## The stop panel

- **The way in** is a stop's row in an opened Near you item, a sign
  after picking a place in search, a stop's mark on the map, or a stop
  on a route's diagram. The panel is the same from each.
- **A sheet over the map** that fits its rows, never taller than half
  the screen. The map keeps the rest.
- **Its sign** (see A view's head) holds the stop's key, its name, and the
  star that saves it.
- **Under the sign:** the distance and the age of the live data
  ("Updated 8 s ago"). The age is left out when no route at the stop
  has live data, since it would say nothing about them. Wheelchair
  access shows only when the stop isn't step-free, since almost every
  stop is: "No step-free boarding" with the access symbol struck
  through, or "Step-free access not known".
- **One row per route and direction that serves the stop,** as on the
  sign, with every live time. Rows with times come first, soonest
  first; the rest follow, saying why they have none: "No live time"
  when the feed has none for this stop, "No times" for a route in
  neither feed (the metro, the D1 and D2) until its timetable is read, and "Not served" when every trip skips the stop or a
  detour bypasses it. Trips that skip the stop while others serve it
  aren't mentioned: the feed lists skipped visits for trips far ahead
  too, so a count would say little.
- **Live times, and scheduled ones where no vehicle is yet:** a trip
  not yet started gives its time marked as scheduled (see Live times),
  in time order among the live ones, even before the first. A row
  whose times are all scheduled follows the rows with a live time,
  before the rows with none. A time whose vehicle is still on an
  earlier trip is shown like any other; the vehicle panel shows why it
  is far off. Live predictions reach about 45 minutes ahead, so the
  panel adds only a time or two to the sign, which shows live times
  only.
  Times read as in Live times.
- **Timetable times where the feed gives none:** a row takes a trip's
  time from the timetable, up to 8 hours ahead and marked as scheduled,
  when the trip is running but the feed doesn't time it as far as this
  stop, or when it starts 45 minutes or more from now and the feed gives
  it no times yet. A trip due sooner with no times may not run, one
  timed past this stop but not at it may not stop here, and one running
  so late that the feed has it at an earlier stop after its scheduled
  time here can't keep that time, so none of these is shown; a line in
  neither feed takes every trip from now. So at night a
  row shows the night's last trips or the morning's first, and the
  metro's rows have times. A row the feed skips the stop on, or a detour
  bypasses it on, takes none.
- **The next time stands beside the destination, large;** the later ones
  are on a line of their own under both, so a destination wraps only
  where it meets the next time. An opened Near you item does the same.
- **A row's length:** every live time, then the soonest scheduled ones up
  to three in all. No time these rules allow is left out between two
  shown, and a trip the feed lists hours early doesn't make a row long.
- **A time whose vehicle is on the map has a dot** in the route's
  colour: tapping it follows that vehicle. In dark mode a colour that
  would sink into the sheet (SEPTA's near-black, most routes') gives a
  dot in the ink, with no edge: an edged one reads as hollow, which
  means old data. A time whose vehicle has no
  position, or that is scheduled, has no dot, and tapping it does
  nothing. Tapping a row opens
  the route's view at this stop, in the row's direction.
- **A detour that bypasses the stop** has a notice above the rows (see
  Detour notices). In a place's panel, where tapping opens the stop,
  the row names its streets instead, beside a magenta diamond ("Detour
  via Erie Av, 2nd St and Glenwood Av").
- **Under its row,** a closure for that route and direction near the
  stop says "A stop near here is closed", with SEPTA's own name for the
  place under it: the notice names no stop, so the rider judges which
  it is.
- **The map** draws the stop with its key and the vehicles that have a
  live time at it, centred on the stop and zoomed out just far enough to
  hold each row's next vehicle.
  Those vehicles are drawn at any zoom, since there are few. A stop with
  no vehicles bound for it is shown at street scale.
- **The stop's routes lead the map:** each row's route, in the row's
  direction, in its colour and cased (cream in dark mode), its rare
  pieces too. Where routes share a street they overlap at one width, the
  route the panel was opened from on top, so routes of one colour stay
  one line. The rest of the network steps back: a faint bus web, and
  faint metro and trolley lines for the city's structure.

## The vehicle panel

- **The way in** is a time with a dot in the stop panel or on a stop's
  sign (which opens the stop under the vehicle), a vehicle on the map,
  or a vehicle on a route's diagram.
- **Following one vehicle looks unlike a route's view,** on the map and
  in the sheet: the vehicle followed is the only mark in an ink ring,
  and its capsule leads the panel's sign. Opening it, the
  tapped capsule grows into its ring while the route's other vehicles
  shrink to dots, in about 250 ms; closing reverses it.
- **Its sign** (see A view's head) holds the vehicle's capsule and "To" its
  destination, in the route's colour. Under it: the direction, the
  vehicle's mode and fleet number, which match it to the vehicle in the
  street, and the position's age ("Eastbound · Bus 3237 · Position 2 s
  old").
- **The trip's stops still ahead are a line diagram,** as on a route's
  view: the vehicle at its top, the way behind it faded, and each stop
  with this vehicle's time (see Live times). The trip feed keeps a stop
  for a while after the vehicle passes it, so the diagram starts at the
  stop the vehicle's position names, when the trip lists it once. A stop the trip skips is hollow and faded, "Not served"; on a
  detour, the vehicle rides the magenta branch beside them.
- **The stops behind the vehicle fold above it:** a quiet row, "Earlier
  stops (32)" with a chevron on the line, unfolds them between it and
  the vehicle, faded on the faded line, with grey squares and no times,
  since the feed doesn't say when the vehicle passed. Unfolding keeps
  the vehicle in sight, mid-sheet, with the stops it passed last just
  above it; folding again keeps the row in sight. They come from the
  route's timetable, only when the trip's listed stops sit there at
  their `stop_sequence`, and end before the stop the position names,
  which the feed can drop before the vehicle reaches it. Otherwise
  there is no row. A stop a detour skipped can't be told from the
  timetable, so it is listed with the rest. Folded again for each
  vehicle opened.
- **The next trip is joined on** wherever the feed names one: at the
  terminus, a turn row ("Then to Torresdale-Cottman", the direction,
  and when it leaves which stop), a dotted line for the layover, then
  that trip's stops. A time in the stop panel can belong to the
  vehicle's next trip, and this shows why it is so far off. A next
  trip on another route leads its turn row with that route's badge,
  and its stops' line takes that route's colour. A next trip that
  leaves from the stop where this one ends doesn't list it again: the
  turn row says when it leaves.
- **The diagram ends where live times end,** about 45 minutes ahead,
  with "Later stops: no live times yet" when the trip goes on past
  them: when its last listed stop is short of its direction's last
  and 40 minutes or more ahead. A trip that ends sooner, short of its
  direction's last stop, may turn back there, so nothing is said.
- **Opened from a stop,** the diagram opens at the vehicle; the rider's
  stop is on its tinted plate with its key, and the stops after it are
  faded. Nothing is collapsed, however far down the stop is: the map's
  key shows where it is.
- **The rider's stop stays in view, and is named once:** opened from a
  stop, its tinted row (its key, its name, this vehicle's time) sticks to
  the sheet's foot until the diagram is scrolled to its place, and to the
  foot of the panel's head once scrolled past. Away from its place a gap
  in the line sets it apart, so it doesn't read as next to a stop it isn't
  next to. A tap on it scrolls to its place, at the sheet's foot, so the
  stops before it show.
  - **A stop the diagram doesn't list** has its row in the head instead.
    Once the vehicle has passed the stop, the row is faded and says
    "Passed" where the time was; the feed doesn't say when, so no time is
    given. "Passed" needs the page to have seen the stop ahead on the
    vehicle's current trip and then seen it drop out; otherwise the row
    says "No live time".
  - **A stop the trip skips** says "Not served".
  - **Opened any other way** (the map, a route's diagram, a shared link to
    the vehicle alone), there is no rider's stop until one is picked.
- **A tap on a stop ahead makes it the rider's stop,** and the panel
  acts as if opened from it: the stop's panel goes under the vehicle's,
  so the back chevron and Back land on it rather than undo the pick, and
  the map frames the vehicle and the stop and follows again. Only the
  current trip's stops can be picked: not the next trip's, after the
  turn row, nor a stop the trip skips. A tap on another stop makes that
  one the rider's, the stop it leaves staying under it (the chevron goes
  back to the new stop, then the old); closing the vehicle clears it. As on a
  route's diagram, the stop's name is the button and its row is tinted
  under the mouse, with no other mark.
- **The map** is framed on the vehicle and the rider's stop when
  opened from a stop, else on the vehicle at street scale. The trip's
  way ahead is in the route's colour and cased, the way behind faded.
  Past the trip's last listed stop the line stays ahead when the trip
  goes on ("Later stops: no live times yet"), and is faded when the trip
  ends short, since it may turn back there. The next trip isn't drawn:
  it mostly runs back over the way behind, and the diagram shows it. The
  route's other direction is faded like the way behind, so the route's
  other vehicles always sit on a line. Opened from a stop, each stop the
  trip still serves before the rider's is a small sheet-coloured square
  keyed in the route's colour, from zoom 15, so the rider can count
  them; a stop it skips or a detour bypasses has none. The vehicle is a capsule 1.3
  times its usual size inside an ink ring, its nose on the ring as
  large and in ink, since it points along a line in the vehicle's own
  colour; the route's other vehicles
  are small dots in its colour, without numbers, there for gaps and
  bunching rather than to be read, each with a small nose for its
  heading.
  The map glides only when the vehicle nears the frame's edge: with the
  rider's stop open under it, to frame the vehicle and the stop
  together, so the rider sees it coming; else, and once the vehicle has
  passed the stop, to centre it. A pan by
  the rider stops following, as does a tap on locate. The follow button, above the locate
  button, shows while a vehicle is open: filled while following,
  outlined once the rider pans away; a tap follows again.
- **An old position** (2 minutes or more) is hollow on the map and the
  diagram, and the line under the sign reads "Last position 6 min
  ago", in ink. Its times stay while the trip feed gives them.
- **A vehicle that leaves the feed** while the panel is open stays at
  its last position, hollow; the line under the sign reads "No longer
  in the live feed", and its times are dropped, since nothing updates
  them.
- **A vehicle with no trip** opens a short panel: "Vehicle 3813" on a grey
  sign, "No trip listed" and the position's age. It says
  "Vehicle", since its mode isn't known, and nothing more, since
  "Not in service" would be a guess. A trip update naming the vehicle
  doesn't change this: its position decides.

## Detour notices

- **A notice is a plate keyed in magenta:** a magenta edge at its left
  and the detour's diamond, its title ("Southbound detour", or "Detour"
  when the direction isn't named), and under it the streets it takes
  ("via Erie Av, 2nd St and Glenwood Av"), or its hours and end when
  the data names no streets. Two detours in one direction are two
  notices. Closures have none: the map, the stop panel and Detours now
  show them.
- **Tapping it unfolds SEPTA's words:** the reason and the hours and end
  ("Construction · Until Jan 31, 2027"; the year only when it isn't this
  one, the time only when it isn't the day's end), then SEPTA's message
  in quotes, as SEPTA wrote it. A chevron shows which way it folds.
- **On a route's view,** an unfolded notice whose bypassed stops are
  placed on the route offers "Show on the diagram", which opens its
  direction and scrolls to where the branch leaves. The overview has no
  notices: its map's marks and Detours now stand for them.
- **In the stop panel,** above the rows, a detour that bypasses the stop
  says "[badge] doesn't stop here", with "Detour via …" under it, in
  route-number order so the notices don't move as the rows reorder by
  time. A detour whose bypassed stops aren't placed is left off: it may
  not touch the stop.
- **In the vehicle panel,** between the sign and the diagram, "Detour
  ahead" with the streets when the detour's skipped stretch overlaps
  the trip's stops still to come, by their places in the direction's
  stop list (the feed may drop a skipped stop or list it as skipped),
  and "On detour" once the trip's next stop is one it skips. A detour
  the trip has passed or won't reach has none. When the detour's
  stops or the trip's can't be placed, "Southbound is on detour", with
  its hours and end under it: true, though it may be behind the
  vehicle.

## Live times

The same everywhere a live time shows: signs, the stop panel, a route's
view and the vehicle panel.

- **Whole minutes, rounded down** ("4 min" from 4 min 50 s), so a rider
  is never told there is more time than there is.
- **Under a minute says "Due".** The trip feed lags the position, so
  "Now" would claim the vehicle is there. A time that passes before the
  feed drops it stays "Due"; a countdown never goes negative.
- **A time an hour or more away is a clock time** ("5:42").
- **Countdowns tick between feed updates:** the page keeps each
  predicted time as a moment and counts again at every minute boundary
  and on each update, so a number never sits a minute too high between
  polls.
- **Scheduled times:** a trip not yet started has a placeholder for its
  vehicle and the schedule's times, up to about 100 minutes ahead. Its
  time is always a clock time with "sched." after it ("5:12 sched."),
  lighter and smaller than a live time, so it never reads as live: a
  countdown would suggest a vehicle is being tracked. It is never "Due",
  has no dot and doesn't tick, and once it has passed it is dropped,
  since no vehicle says the trip is late. The stop panel, Near you and
  a route's view show them; signs and the vehicle panel
  don't. Where the feed gives none, only the stop panel has times from
  the timetable, read the same way.
- **Cancelled trips aren't shown yet** (see [backlog.md](backlog.md)).

## Words

- **Voice:** neutral and factual.
- **The page's title names the view on top,** so tabs, history and
  bookmarks can be told apart: "Erie Av & Broad St · Curbside", "Route
  56 · Curbside", "Route 56 to Torresdale-Cottman · Curbside" for a
  vehicle, "Detours now · Curbside". The overview is "Curbside".
- **A shared link's preview** is a title and a line of text, the same
  for every link, since the page is one static file.
- **Language:** English, ready for Spanish: no words inside images, and
  room in every layout for longer text.
