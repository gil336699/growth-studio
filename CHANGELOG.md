# Growth Studio Changelog

## 0.24.0 2026-12-31

**An experiment to try: Turn it as it grows** (Explore › Experiment). Gravity stays in the room while you turn the model, as it would for a bowl of soft clay in your hands. Drag the model, or press the arrow keys, and what grows hangs toward the floor however you hold it: turn a bowl upside down, and within seconds its rim curls back the other way. **Done**, Esc or Back keeps the form, and one **Undo** puts the model back as it was. You can paint while it grows and turns. Nothing changes if you don't use it, and your own gravity setting comes back after.

**Fixes**

- **The timeline keeps what you paint.** Paint, a layer or a preset you changed while growth stood at a snapshot was lost when you went back to that snapshot later. So a preset applied before Play, or paint, was gone at step 0, and paint added after **Step** was gone after one look back. Now each snapshot has what you did there.
- **Every project the page can save opens again.** One with a phase of more than 100,000 steps, more than 32 phases or layers, a line of more than 256 points, or a stop after step 1,000,000 was saved, but then refused as "missing or damaged". Files saved that way open now.
- **Variants belong to their model.** They stayed on the Explore tab after another model was opened, and **Use** then put the old shape under the new model's name. Now they go with their model. If the model has grown on since the variants were made, **Use** asks before it discards that growth, and the timeline no longer mixes the two.
- **A changed setting counts as unsaved.** After a save, a new growth rate, gravity or stop still read "All changes saved", and closing the tab lost it without a question.
- On touch screens, **Got it** in the quick start no longer touches the text above it.

## 0.23.0 2026-12-29

- **An upload's flat bottom stays flat without a preset too.** An open model that stands on a flat bottom, such as a vase or a cup, now opens with **Hold the flat bottom** on (Simulation › Gravity), and the status says so. Before, only the presets did that. On a vase base 60 mm across, grown for 600 steps as it opens, the bottom sank and bent by 0.24 to 0.75 mm; now it doesn't move. Its walls still move with the folds, and its width changes by about 1.5%.
  - Turn it off to grow as before; Reset leaves it as you set it. The next model you open starts with it on again. Projects you saved open with it as they were saved.
  - A pot with a hole in its bottom opens with all its rims growing, the hole's too, which isn't held. Choose **Upper rim** in the Rim layer, and the whole bottom stays flat.
- **Longer messages beside the playback buttons show in full.** In a window 900 to 1,350 px wide, the buttons could leave them too little room: with Bloom, whose **Run phases** button stands there too, almost none. In a narrow dock the message now gets a line of its own under the buttons, and a long one takes up to three lines. The message for a mesh prepared in Remesh Studio is shorter, since its name and triangles are on its card.
- **A sheet that is flat but for a small bump or a very low lip grows like a flat sheet.** It counted as standing on a flat bottom, so a preset held its middle still, and Brain folds kept nearly all of it from growing. Now neither does. You can still turn **Hold the flat bottom** on for it. A tray stands on its bottom as before, if its open edge is more than 2% of its width above it: more than 4 mm on a tray 200 mm wide.

## 0.22.0 2026-12-28

- **Presets keep a flat bottom flat.** On a model that stands on a flat bottom, every preset now holds that bottom still. Before, the whole sheet settled as its rim grew, and the bottom bent. On a vase base 60 mm across, grown with Lettuce edge, only 12.2 of the bottom's 29.4 cm² touched the bed, with Add thickness on; now all of it does. With Coral, which bent it by up to 2.3 mm, almost none of it did.
  - Only the bottom is held. The walls still move with the folds, so the forms keep their look: on that vase base, their size changes by about 1 mm at most. The two Collars, which have gravity, come out exactly as before.
  - The status says so when you apply a preset, or that the bottom has already bent, or that part of it grows, as on a very low plate. **Hold the flat bottom** (Simulation › Gravity) is a switch of its own, so you can turn it off to grow as before, or on without a preset. Reset leaves it as you set it, and the next rim preset turns it on again. Brain folds holds everything it keeps from growing, as before. Projects you saved keep growing as they did.
- **Clean cups are no longer said to cross themselves.** The test for crossings could call two faces crossing that lie side by side in one flat, upright wall. Then a clean model opened with "The starting surface crosses itself" and couldn't grow until you chose Grow anyway. Straight-sided round cups met it most: 115 of 466 random ones with 48 to 128 sides, and one of 530 with fewer. Now none does. A few that opened well stopped growing for good later, with gravity or **Hold parts that don't grow** on, and that is fixed too. Models that never met this grow exactly as before: nine of them, grown in full, match 0.19.2 point for point.
- **A tall pot with a round bottom no longer counts as standing on a flat one**, so Brain folds doesn't keep its lowest fifth from growing.
- A switch you can't use now looks dimmed, and the two holds say why.

## 0.21.0 2026-12-28

Fixes from three reviews of 0.20.1, by a user, a developer and a UI/UX tester, from a check of what the app's texts claim, from a review of the fixes themselves, and from six checks of what happens between features: one after another, two together, and in the browser, on an iPhone and in the slicer.

- **On phones the 3D view keeps 60% of the screen.** Only the tools stand over it. The timeline, and the settings of the brush and of Print check, now come below it. Before, they stood over it too, and on a small phone (360 × 640) Print check left a strip of 10 px of the model. **Undo** stands with the brush's settings; before, it was cut off at the screen's edge. Swiping the page over a slider no longer changes that setting.
- **Frame shows the whole model.** Frame (F) moves back until a grown model fits between the panels. Before, it only went back to the first view, and a disk grown to 2.4 times its size ran under the panels and past the bottom of the window. A model or project you open is framed too; before, the camera stayed where the last model had left it, so a new one could open half out of view.
- **Leaving the page asks first.** With unsaved work, closing the tab, reloading or going back brings up the browser's own question. Before, the work was gone. Safari on an iPhone or iPad has no such question, so save there first. While the page loads it says so, and it says what to do if it can't load.
- **Flat base closes shapes that cross themselves.** Where bodies touch or overlap, or folds cross, the cut along the bottom could stay open, so a slicer might fill it wrongly: on a keychain tag, along up to 839 edges. Some shapes stopped with an error. Now each body that stands on the bed gets its own cap. Shapes whose cut closed before are cut exactly as before. With Flat base on, Print check counts each place on the bed once, also where the caps of two bodies overlap.
- **Bodies that touch or overlap all face outward.** One of them could open inside out, as if it were a hollow in the other, then grow and export that way: two 10 mm boxes that overlap by half were exported as 1,000 mm³ and -1,000 mm³. Now only a piece that others close in on every side can be a hollow, and where pieces touch, the way they face in the file counts too. A room that runs through several overlapping bodies stays a hollow; before, it could be filled in. Files with many thin bodies open sooner: one of thin boards takes 6 s instead of 58 s. A project saved before keeps its shape as it was; upload the file again to put it right.
- **Each preset stops where it should.** Bloom after Collar kept Collar's stop, so it ended at step 401 of its 700. Now every preset brings its own stop, and clears the phases another preset had set, also while they run. Phases you made yourself stay. If you remove the last phase while the phases run, growth stops. After **Brain folds**, a rim preset or another surface kept its fine mesh, about half the split length and over ten times the vertices, and on a vase its held bottom; now they go with it, or with the next Reset once the model has grown. What you set yourself stays or comes back: settings, phases, and strokes of your own under Brain folds' erase. A project saves what its preset changed, so this holds after you open it again too.
- **Rim fold size can be moved back.** It scales every rim's width and the bend together, and going back gives what you had. Before, it set them to values of its own: moving it and putting it back changed the bend from 6.5% to 12.2%, and gave all of Bloom's rims one width.
- **The Mesh menu shows its lines on a closed shape.** The print solid covers them, so on a paused brain Triangles, Voronoi and Cell fans changed nothing. Choosing one now puts the print solid aside, and Surface brings it back.
- **Voronoi and Cell fans draw every border.** On uploads, borders that run exactly along an edge of the mesh were left out: 15 on a pot. On the default disk, lines at the rim of a dense mesh cut straight across its ruffles, up to 256 of them; now they follow the rim.
- **Easier to read and to press.** All text reaches a contrast of 4.5:1, also where a white model lies behind the glass. Before, 41 of the 113 texts on the first screen fell short, and the "Mesh detail limit" warning stood at 1.7:1. Controls are at least 28 px high, or 44 px on touch screens. With the system's Increase contrast on, every control shows its edge.
- **The keyboard works everywhere.** In Safari, Tab stays inside an open dialog, and no shortcut acts on the page behind one. In Chrome, shortcuts keep working after you move a slider, flip a switch or use a menu. The words with a dotted underline explain themselves with Tab (in Safari with Option-Tab, unless Keyboard navigation is on in the Mac's Keyboard settings), and with a tap on touch screens.
- **Quick start goes all the way to a print.** It has a fourth step, how to export one, and closes the first time you press Play growth. Buttons that are off while the model grows, such as Snapshot, say so.
- **A damaged file says what is wrong with it.** An empty file, one that is cut short, one that isn't a mesh, and a project from a newer version each get their own message, with what to do next. Before, they all read "It could not be read as an STL mesh" or "missing or invalid design data". A binary STL opens whenever all its triangles are there, even if its name starts with "solid" and a byte or two at its end is missing or left over, and one with a stray byte no longer slips past the size limit.
- **Smaller fixes**
  - **Flat base** cuts at most about a quarter off a small shape. One under 1 mm tall, as from a file in inches, was cut away whole, and exported as an empty file called a closed solid.
  - The default disk's print is as long as asked. With a thick wall on a small disk it was off, on a flat one 10.71 mm instead of 10 with a 5 mm wall, and on a ruffled one up to 2.6 mm at 20 mm. Where folds hold so thick a wall apart that the size can't be reached, the page says how long the print is.
  - Where a wall is so thick for its folds that the solid turns inside out, the page says so.
  - On an iPhone, tapping a field or a menu no longer zooms the page in.
  - The keyboard keeps its place: after Step, Stop or Built-in brain it went back to the top of the page. In Safari, a dialog answered by keyboard could leave a tooltip on the screen.
  - If the built-in brain, the check of a wall or the way to Remesh Studio fails, the message says what to do, such as check the connection, instead of the browser's own error.
  - After Stop, the status reads Paused, not "Contact corrected last step", which looked like an error.
  - Save and Export say where the file went. They used to tell people in Safari to open Safari.
  - The timeline no longer jumps up by 23 px when you click it, and each snapshot's mark stands where the handle stops for it.
  - Grow anyway is asked once per file, not again after Reset or back at step 0.
  - The status says what to do next for the model as it is. A rim preset on a closed shape, which has no rims to grow, used to say "Press Play growth" while Play was off.
  - The Edges tool is off on the built-in brain, which has no designed edges. While it's on, Print check colors and counts the surface it shows.
  - Explore › Variants gives Repel distance in millimeters, as its slider does.
  - Continuing from a variant clears what was said about the last export.
  - Without Add thickness, the line under Export says how wide a slicer would read the default disk: 2 mm at the start.
- **Texts that were wrong.** Target strain is how far a spot at full strength has been told to grow; with noise or a weak layer, no spot may get that far. Erase removes paint and blocks the other layers in one stroke. Mesh detail limit is the most vertices the mesh can have, not the most growth can add. Medium folds are wider than a real brain's, not smaller. Damping above about 30% only makes the sheet settle more slowly. One Fold size can give wider folds on a coarse file. A rim preset can bend a flat bottom by up to about half a millimeter, unless **Hold parts that don't grow** is on (README › Known limits).

## 0.20.1 2026-12-26

- **The default disk no longer freezes the page as it grows, or takes it down.** The page itself worked out the lines of the Voronoi view, again each time the disk got new points, and twice the points took it four times as long: in Safari's engine 0.6 s at 1,000 points and 10 s at 4,000. Near 5,000 points it failed, and an error there blanked the whole page, with any unsaved work. With **No limit** on, that came within a minute or so. 0.19.2 and earlier did the same; 0.20.0 only got there sooner, since it grows faster. Now a background worker makes the lines, 550 times as fast at 4,000 points (0.02 s), and the page only draws them. In WebKit, Safari's engine, the disk grew with No limit for 8 minutes, to 36,000 points, without a pause longer than 0.09 s.
- **The lines are the same ones**, and they stay on while you scrub the timeline. Uploaded models get theirs sooner too. In Safari's engine, a keychain tag's take 0.3 s instead of 3.6 s, and those of an STL of 181,000 triangles 2 s instead of 16 s, which ended in a freeze of over a second (3 s in Chrome).
- **A tab left open while a new version goes live keeps working.** The files its background workers need are gone from the site by then, so growth stopped with "could not start in this browser", and Save then did nothing. Now the page does their work itself: the model grows, less smoothly if it's a big one, and saves. Reload to get the new version.
- **If the 3D view ever fails, only the view stops.** A card takes its place, growth pauses, and you can save the project and show the view again. The card also comes up if the graphics chip drops out, for example after sleep, and it says so if the browser has no WebGL. Before, a failed view blanked the page.
- **Step shows its steps on a big disk.** It ran all 100 of them before showing any, which on a dense disk looked like a freeze. Stop now works in between. **Stop at** stops at the same step at every Playback speed.
- **Huge models leave more memory free.** The timeline still keeps up to 80 snapshots, but no more than 2 million points in all of them: 80 snapshots of up to 25,000 points, fewer of bigger models.
- **Projects saved from a variant open again.** Explore › Variants could take a setting past the end of its slider, such as Bend stiffness to 32%, and a project saved with that was refused as invalid. Variants now stay inside the sliders, and projects saved that way open.
- Export says "Closed solid" only when the check found the solid closed. Where it isn't, it now says along how many edges, instead of calling it closed. The message goes when you grow on.
- The notice about a dense mesh gives advice that fits: a file can be reduced, while a mesh that growth refined stops refining when you turn off No limit or lower Mesh detail limit. It used to tell a grown disk to use Fusion's Reduce.

## 0.20.0 2026-12-19

- **Growth runs about 3.4 times as fast, and grows exactly the same shapes.** In Chrome the built-in brain grows its 420 steps in 27 s instead of 93 s, and in 40 s instead of 158 s with Fine folds, and each exported STL is the same file, byte for byte. Across nine models, from the default disk to the brain, the physics takes 66 s where it took 225 s: 2.6 times as fast on the default disk, 3.4 on the weave vase, 3.5 on a pot, and 3.9 on the brain (in Node on an M1 Max; README › Speed). Each model grows as it did in 0.19.2, bit for bit, so a project saved in 0.19.2 carries on the same.
- **Slow models gain the most.** In the app, a model grows at most one step each 40 ms at Playback speed 1, so you can watch it, and small meshes already ran that fast: Bloom on the weave vase runs 23 steps a second up to about 2,400 vertices, as before. Models whose steps take longer, such as the brain, now grow 3 to 4 times as fast. With No limit, Bloom still runs 20 to 23 steps a second at 6,084 vertices, where 0.19.2 had slowed to 11. Raising Playback speed under Simulation › Advanced now pays off on small meshes too: at 3, Bloom runs 62 steps a second below 1,600 vertices and 43 around 2,000, where 0.19.2 ran about 23, since each update stops adding steps after 12 ms and 0.19.2's steps took longer than that.
- **How.** Most of a step goes to keeping the surface from passing through itself: for every point and edge, finding the nearest part of the surface within reach, and checking that no two faces cross.
  - The faces sit in small groups in a tree. Each group now keeps a list of the groups near it, made once a step and shared by the three searches, instead of each search walking down the tree from its top. When only a few points move, the lists are patched, and only the boxes around those points are updated.
  - Before an edge's exact distance is measured, a quick lower bound, taken along the line between the two edges' midpoints, rules out most edges farther than the closest found so far.
  - Before the full crossing test, a quick test of which side of each face's plane the other face's corners lie on rules out most pairs.
  - Where the old searches kept the first of two equally close faces or edges they met, the new ones keep the same one.
  - Stretching and bending visit springs and hinges in an order the processor can overlap, while each still comes after every earlier one it shares a point with, so every number comes out the same.
  - A model that has blown up, with a point that is no number (NaN) or at infinity, is checked by 0.19.2's own code, so even that comes out the same.
- Tests run the 0.19.2 code beside the new code and compare every number: crumpled sheets, exact ties, points with no number (NaN) or at infinity, moved points, faces that touch to within 10^-15, a corner beside a sliver face, a wider Repel distance, and 600 single pairs of faces. The nine models, grown in full, match 0.19.2 at every 100th step.

## 0.19.2 2026-11-30

- A mesh sent from Remesh Studio must carry the time it was sent, so an older send can never replace a newer one. Shared with Remesh Studio 1.0.0.

## 0.19.1 2026-11-30

- **A mesh from Remesh Studio opens in one tab.** With two Growth Studio tabs open, both opened it; now only the tab Remesh Studio heard from does. A tab that closes says so, so Remesh Studio opens a new one instead of sending to nothing.
- **Unsaved work is checked when the mesh arrives.** A tab opened by Send waits a few seconds for the mesh; work done meanwhile is now protected by the usual question. A mesh sent earlier never replaces one sent later, and the mesh waiting in the browser's storage is deleted as soon as it is read, even if you cancel.
- **Sent meshes are checked** for missing points, invalid coordinates and a bad split length, and refused with a plain message.
- The status after opening a mesh from Remesh Studio fits its two lines ("Opened Sample vase remeshed from Remesh Studio: 6,104 triangles, split length 4.0 mm."), and the model shows its own name, not ".stl".
- OBJ files whose fields are separated by tabs, or whose faces come before their points, open.
- The almost-closed warning says OBJ for an OBJ.

## 0.19.0 2026-11-30

- **Open meshes from Remesh Studio.** Remesh Studio 0.4.0's **Send to Growth Studio** opens its mesh here without a file: in a Growth Studio tab that's already open, which asks first if there is unsaved work, or in a new tab. The status says where it came from: "Opened Sample vase remeshed from Remesh Studio: 6,104 triangles." Before, a remeshed mesh had to be exported as STL and uploaded.
- **Prepared flat areas are left alone.** A mesh Remesh Studio remeshed keeps its flat areas as they are. Before, Growth Studio rebuilt every flat area of 8 or more faces with its own grid, which redid a remeshed vase's flat bottom and any part kept as it was designed. Its edges are still split where they are too long: 1 split on Remesh Studio's sample vase.
- **Remesh edge length follows the split length.** On an open surface from Remesh Studio, Remesh edge length is set to the split length it was remeshed for, before the surface is prepared; if Growth Studio's range of 0.05–0.25 of the model's radius clips it, the status says so. A closed shape keeps Fold size's split length.
- **Upload STL or OBJ.** OBJ files open as STL does, through the same checks. An OBJ from Remesh Studio, whose first line names its split length, opens like a mesh it sent.

## 0.18.1 2026-11-25

- **The page stays responsive while the print solid is made.** The print solid, with its smoothing, its rounds and the checks each round makes, and its wall or flat base, is now made in a background worker, so the 3D view, orbiting and the other controls keep working meanwhile. Before, it was made on the page when growth paused. In Chrome, on a finely meshed vase base, 60 mm across and 98,000 triangles, with Light smoothing, a 1.2 mm wall and a 2 mm round on its bottom loop, each change to the round froze the page for about 1.8 s. A click on a tab or another control during it made the print start over, about 3.5 s in all, and ten quick steps of the Radius slider, 60 ms apart, froze it twice, 3.4 s in all. Now the page pauses only to draw the new print, for under 0.1 s, and a click is answered at once. The round shows about 2.0 s after a change, 0.2 s later than 0.18.0 showed it when nothing else was touched, since a print waits 0.1 s for further changes before it starts. After ten quick steps it shows 2.6 s after the first. The print is the same, bit for bit, and so is the STL Export writes.
- **Until a new print is ready, the app says so.** While you change its settings, the 3D view keeps the last print, and the Edges cards and the status line under the solid read **Updating the print…**. Export is unavailable until the print is ready, and its tooltip and the line under it say so. A change while a print is being made stops it and starts the new one, so ten quick steps of a slider make one print. Turning Add thickness off and on again shows the last print at once.
- Where a browser can't start the worker, the page makes the print itself and waits for it, as before.
- On a closed shape, Export OBJ's tooltip now says it saves the print solid, as Export STL's does.

## 0.18.0 2026-11-24

- **Edges tool: keep a designed edge sharp, or round it in mm.** The new **Edges** tool (D) above the 3D view shows an uploaded STL's design borders. Those are its sharp edges, and places where a flat face meets a curve, such as where a fillet starts. Click one to choose its whole loop, up to a corner; Shift-click adds a loop, and Option-click removes one. On a touch screen, a tap adds a loop and a second tap removes it. The print card lists the loops, each **Keep sharp** or **Round**, with a radius from 0.5 to 10 mm.
  - **Keep sharp** keeps a loop that closes all the way round fully sharp, whatever Smooth surface and Bevel do. Before, only edges sharper than the Sharp edge angle stayed sharp, and Bevel rounded them all alike. A loop with ends, such as one edge of a box, is only as sharp at its ends as the edges it meets there, so with Bevel above 0% it fades out toward them.
  - **Round** makes a true round on the print: the surface a ball of that radius leaves when rolled along the edge. It's made after smoothing and before the wall or flat base. A 2 mm round on a cylinder's bottom rim, exported from the app, lies within 0.022 mm of a true 2 mm circle. Rounds are made only on loops that close all the way round, and only where the shape hasn't grown: a loop on a part that grew is smoothed with the rest.
  - On an open sheet the round is made on the sheet, before its wall, and the wall follows it, so its faces there are rounds too: with a 1.2 mm wall on both sides, a 2 mm round prints 2.6 mm outside and 1.4 mm inside. A round too small for the wall on its inner side would fold that face, so it's left sharp, and the card says how large a round fits; so is a round along which the wall would cross itself, as where it comes close to another part of the sheet.
  - On a closed shape, a round cuts into the wall behind it. One that would leave that wall thinner than 0.8 mm, or than the shape's own walls beside it where those are thinner, is left sharp, and the card says how thin: a 3 mm round on a pot with 1.2 mm walls would leave 0.45 mm at the corner.
  - A loop the round doesn't fit is left sharp, and the card says why: another sharp edge meets it, as at a box's corner; the round would reach another sharp edge or an open rim, meet itself across a narrow face, or curve more tightly than the round; its faces meet at less than 10°; a face would turn over; the round would cut through to another part of the surface, as through a pot's thin wall, or leave the wall there too thin; on a sheet, the wall doesn't fit it; or Flat base cuts it away.
  - The loops are saved with the project.
- **The print solid's crossing check counts fewer places where faces only touch.** Its triangle test has a fixed tolerance, so it counted a face whose corner lies on another face's plane, just past that face's edge, as crossing it, and two faces in one plane that only meet along an edge. Rounds often make faces like the first. Faces that pass through each other or meet along a line still count, and so do faces lying on each other, now also when rounding tilts one of them a little. On a keychain tag whose lettering lies on its plate, the print solid's count drops from 3,818 places to 655, and with Light smoothing from 5,516 to 2,004. In a tilted plane, the test still finds only about a third of the faces lying on each other, as before.
- **Open STLs whose faces a CAD export turned the wrong way are turned back**, as closed ones already were, keeping the way most of each surface faces. One turned face in a flat bottom made the Edges tool find sharp edges across it, and left the bottom's loop without a round.

## 0.16.1 2026-11-24

- **STLs whose bodies touch open again.** 0.16.0 refused some STLs whose bodies, exported together, touch, such as a keychain tag whose lettering lies on its plate; 0.15.0 opened them. Now each body opens as its own closed solid, with its own copies of the points they share.
  - The card then says the surface crosses itself, as it does wherever bodies overlap or touch along a line or over an area, and offers Grow anyway. For that tag it counts 3,818 places; for two boxes meeting only along an edge, 342. Before 0.16.0, brain mode's voxel rebuild merged such bodies without saying so. Combining the bodies in your CAD tool gives a cleaner print.
  - Bodies are still refused, with how to combine them, when the edges they share close into a loop, as around a face whose outline both bodies' meshes have in common.
- **Bodies lying on each other face outward.** A body whose first face in the STL lay flat on another body could open inside out, as if it were a hollow: a 16 × 8 × 10 mm block under a 20 × 20 × 10 mm plate opened as 2,720 mm³ in all instead of 5,280. Now each body is checked from a point just inside it.

## 0.16.0 2026-11-24

- **One tool instead of Sheet and Brain mode.** The Starting surface card has three starting surfaces: **Default disk**, **Built-in brain** and **Upload STL**. Before, a Sheet / Brain switch chose between two modes, each with its own upload button.
  - An STL opens as it is. An open surface, such as a vase, grows from its rims. A closed shape grows over its whole surface with Brain folds, as brain mode did.
  - Every preset is offered for every shape. Rim presets grow from open rims, so on a closed shape only Brain folds and paint grow.
- **Closed shapes are no longer rebuilt.** An uploaded closed STL keeps its own triangles, so thin walls and designed edges stay. Before, brain mode rebuilt it on a voxel grid, which erased walls thinner than about a fold and rounded designed edges.
  - A pen holder with 2.4 mm walls, refused by 0.15.0, now opens. Its print solid at the start keeps 99.7% of the STL's volume, within 0.2 mm of its size, and all 55 cm² of its flat bottom.
  - Faces a CAD export turned the wrong way are turned back; a sealed hollow's inner wall keeps facing into the hollow. Two bodies exported together that touch are refused, with how to combine them. An STL whose open edges are short, like a hairline gap, opens as an open surface, with a note saying how to close them.
  - If it stands on a flat bottom, the bottom and the lowest fifth of the wall don't grow and are held still, so it keeps standing flat on the bed. The same happens when you apply Brain folds to an open surface. Reset now paints that back; before, Reset cleared it with the rest of the paint.
- **Print solid.** On a closed shape, File › Export mesh has **Print solid** instead of Add thickness: the grown surface itself, smoothed with **Smooth surface**, **Sharp edge angle** and **Bevel sharp edges** as a sheet is, and cut by **Flat base** and **Base cut**. Before, a voxel outer layer was built around it.
  - Nothing is merged, so close folds stay two surfaces. The app checks the solid as it checks a sheet's wall, and shows any crossings in pink.
  - On the built-in brain grown 142 steps, with Fold size changed to Fine at step 83, the Light-smoothed solid with a 5 mm flat base has 107,516 triangles, every edge shared by two faces, and stands on 10.8 cm². On a fully grown brain it builds in about 0.15 s, measured in Node; the outer layer took 2 to 4 s in the app.
- **Sharp edges stay sharp only where the surface hasn't grown.** Where it grew, a designed edge folds with it, and keeping it sharp made smoothing fold the surface over it: the pen holder grown 160 steps at Medium crossed itself in 18 places when Light-smoothed, and now in none; grown at Fine and then Broad, 56 places became 5, at tight folds. Edges that don't grow, such as one around a held flat bottom, stay sharp as before.
- **Fold size works on any shape, at any time.** It moved to the Form tab, and shows whenever something grows over the whole surface. It changes only the split length, so growth carries on at the new size with nothing rebuilt, also on an upload. Before, it rebuilt an uploaded STL before growth.
  - Its lengths scale to the shape, so a size gives folds of the same size compared with any shape.
  - On the built-in brain, changing to Fine at step 83 carried on to step 142, raising the vertex limit from 26,208 to 43,323. Going back to a broader size keeps the raised limit, so growth isn't stopped at the vertices already there.
  - The rim's Fold size slider is now **Rim fold size**.
- **Repel distance in millimeters, from 0 to 12 mm.** Before, it ran from 0.004 to 0.04 model units: up to 2 mm on the default disk at 100 mm. Its tooltip says what a gap needs in print: folds closer than your nozzle width, about 0.4 mm, fuse, and on a sheet the wall fills the gap too. On the default disk the millimeters are for the starting disk at its print size.
- **Gone:** the Sheet and Brain buttons, the voxel rebuild and its Smoothing buttons, Layer thickness, and the refusal of thin walls with its Open in Sheet mode with Brain folds button. Projects saved from brain mode's uploads open as ordinary closed shapes, their rebuilt mesh kept.

## 0.15.0 2026-11-24

- **No limit for mesh detail.** Simulation › Advanced has a **No limit** switch under Mesh detail limit. Growth keeps refining until the mesh has 240,000 vertices, about 480,000 triangles: as large a sheet as Growth Studio can open again. Before, the most was 4× the starting limit.
  - On the weave vase, Bloom reached the default limit, 2,074 vertices, after 135 s and stopped refining. With No limit it went on to 6,084 vertices in four more minutes, while steps slowed from 23 to 12 a second.
  - The one limit left protects your work: with no limit at all, the tab would run out of memory and lose unsaved work.
  - The hint at the limit now mentions No limit. Projects save it; older projects open with it off.
- **Brain mode offers sheet mode for thin walls too.** When brain mode refuses an STL because its walls are thinner than its folds, such as a pen holder exported as a solid with 2.4 mm walls, its message now has the **Open in Sheet mode with Brain folds** button that 0.14.0 added for open STLs. Before, the message only said to use sheet mode.
  - The walls aren't rebuilt there, so they start intact. Their two faces fold separately, so check the thickness after growth.
  - The button spans the panel, so its label no longer wraps onto three lines.

## 0.14.0 2026-11-23

- **Brain mode's refusal of an open STL now has a way forward.** Its message has a button, **Open in Sheet mode with Brain folds**, that loads the same STL as an open sheet with the Brain folds preset in one click. Before, you had to switch modes, upload the file again and find the preset yourself.
  - If the STL stands on a flat bottom, the bottom and the lowest fifth of the wall don't grow and are held still, so it keeps standing flat on the bed. A pen holder grown 300 steps this way kept all 55 cm² of its flat bottom on the bed. With the preset alone, none of it stayed flat.
  - The part that doesn't grow is ordinary paint: brush Paint to grow there anyway.
- **Hold parts that don't grow.** A new switch under Simulation › Gravity holds the parts with no growth exactly where they are, as gravity already does, so an erased flat bottom stays put while the rest folds. It's on whenever gravity is. Projects save it; older projects open with it off.

## 0.13.0 2026-11-23

- **Sharp edge angle.** A new slider above Bevel sets how sharp an edge must be in the starting shape to stay sharp when smoothing: 30° by default, from 10° to 60°. Before, it was a fixed 40°.
  - On a pen holder with a 3 mm chamfer around its bottom, the chamfer bends 45° at the bed and 35° at the wall. 0.12.0 kept only the edge at the bed, and Strong smoothing moved the outside of the chamfer's top edge by up to 0.5 mm. At 30° both edges stay sharp: the exported solid matches the unsmoothed one within 0.07 mm.
  - Lower it to catch softer edges; raise it to smooth the facets of a coarse mesh.
  - The tooltip says how many mesh edges are sharp at the chosen angle.
  - The weave vase (at most 22.5° between faces) and the default disk still have no sharp edges at 30°, so they smooth as before.
- Projects save the angle. Projects saved with 0.12.0 open at 40°, so they export as before.

## 0.12.0 2026-11-23

- **Smooth surface keeps sharp edges.** Edges that bend more than 40° in the starting shape, such as the edge around a vase base's flat bottom, now stay sharp when you smooth, so a print sits flat on the bed with a crisp bottom edge. Before, smoothing rounded them. On a vase base with a flat bottom 60 mm across, grown with Lettuce edge and given a 1.2 mm wall, the Light-smoothed solid stood on a circle 59 mm across instead of 61 mm.
  - Folds that grew are smooth in the starting shape, so they smooth as before. The default disk and the weave vase have no edges that sharp, so nothing changes for them.
  - A very coarse sheet, whose facets bend more than 40°, now keeps them. Raise Bevel to smooth them.
- **Bevel sharp edges.** A new slider under Smooth surface rounds those edges as much as you like. **0%** keeps them sharp. Higher values round them more, and **100%** rounds them like the rest of the surface, as 0.11 did. Any bevel lifts the bottom edge off the bed a little: the vase base stands on about 59 mm from 50% up.
  - Its tooltip says how many mesh edges are sharp, and the status line under the solid says whether they're kept, beveled or rounded.
  - With Smooth surface off, on a sheet too large to smooth, or on a shape with no sharp edges, it's unavailable and says why.
- Projects save the bevel. Projects saved with 0.11 that use smoothing open at 100%, so they export as before. Lower Bevel to keep their sharp edges.
- When a sheet has grown too large for the chosen smoothing, the status line no longer says it was smoothed.
- The browser no longer asks for a missing icon on every load, which showed as an error in its console.

## 0.11.1 2026-11-23

- **A new README demo shows the print check.** The Collar on the weave vase grows a brim that droops and turns red, and with a 1.2 mm wall it needs support on 3.2% of its surface. **From below** shows where: under the brim and on the round bottom rim. The **Collar, upright** preset grows the same flare to 0.4%, only the bottom rim. Before, the demo showed the Bloom preset and Add thickness from 0.8. It's recorded on 0.11.0 with Smooth surface off, its default. The app itself is unchanged.

## 0.11.0 2026-11-23

- **Smooth surface before the wall.** Under **Add thickness** in File › Export mesh, **Smooth surface** smooths the grown sheet before its wall is added, so a coarse sheet prints without facets. **Light** smooths once and **Strong** twice. On the weave vase grown with Collar, upright, the solid goes from 5,570 triangles with visible facets to 20,136 (Light) or 76,256 (Strong), smooth, and still watertight.
  - Each pass splits every triangle into four and moves the corners toward a smooth surface (Loop subdivision). Open rims follow a smooth curve through their own points, so a rim stays a rim and a flat bottom rim stays flat.
  - Folds soften a little. The upright Collar's solid gets about 0.5 mm narrower, from 91.3 to 90.8 mm, and keeps its 101.6 mm height.
  - A level that would pass 400,000 triangles is unavailable, and its button says why.
  - The 3D view, the print check and Export all use the smoothed solid. It's drawn smooth, and overlay colors blend across it.
  - Projects save the setting. Older projects open with it off.

## 0.10.0 2026-11-23

- **Print check.** Choose **Print check** in the Color menu above the 3D view, or press **P**, to see what a slicer would need to support. The model is colored like the Parametric Viewer prototype: green prints, yellow is marginal (up to 10° steeper than the limit), red needs support, and blue touches the bed. Dark dots mark low points hanging in the air, which need a support to start on even when their sides are steep.
  - **Support angle** sets the limit, counted up from the bed as Bambu Studio counts it: 45° by default, the classic rule. Bambu Studio's own default is 30°.
  - The bar below the menu says how much of the surface needs support, how many low points hang in the air, and how much sits on the bed. On the built-in brain's outer layer with a 5 mm flat base: "Needs support 15.1% · 6 low points in the air · 5.7 cm² on the bed", and 7.1% at 30°.
  - It counts the surface the view shows: the solid or outer layer when it's shown, otherwise the sheet, read as a wall with two sides, so it reads about as its solid will. It keeps counting while growth runs, and growth is no slower for it (about 19 s for the Collar either way).
  - **From below** turns the view to look up at the undersides, where supports go.
  - It counts faces on the mesh, so a slicer may differ a little: it skips very small overhangs, and adds supports only when they're switched on.
- **Collar, upright** preset: the Collar with gravity pulling up instead of down, so its brim stands up in pleats instead of drooping flat. On the weave vase at 45°, with a 1.2 mm wall, it needs support on 0.4% of its surface, all of it the round bottom rim, against 3.2% for the Collar.
- Projects save the print check and its support angle. Older projects open at 45°.

## 0.9.1 2026-11-10

- **Fold size keeps growing.** Once a brain has grown, Fine, Medium or Broad no longer rebuild it from the smooth brain. The brain keeps its folds and its timeline, and grows on at the new size from that step, even while it's playing. Before growth, Fold size still rebuilds the starting shape, since there's nothing to lose.
  - If growth had stopped at Stop at, the stop moves 140 steps on, so Play growth carries on. The status line says so.
  - A finer size raises the vertex limit to match, so Fine has room for its smaller triangles.
  - From an earlier step on the timeline, the new size applies when you play from there.
  - Reset goes back to a smooth brain at the current size.
  - A saved project reopens at the size it was growing at.
- **Brain mode says when an upload is too thin for it.** Brain mode rebuilds an STL on a grid as fine as its folds, and walls thinner than that don't survive. Before, a planter with 1.5 mm walls quietly became a 33 mm lump, and a 1.5 mm keychain tag came apart into 3 pieces.
  - The rebuild is now checked against the STL, by volume, size and pieces.
  - A shape that mostly disappears is refused with its wall thickness. The message suggests Light smoothing or Fine folds only if they really keep it, and Sheet mode with the Brain folds preset otherwise, which keeps the walls as they are.
  - A shape that loses part of itself loads with a note that says how much was kept and what keeps more.
  - Before, a closed shape that the rebuild erased was refused as "an open surface".
- **Smoothing for uploads starts at Light.** It keeps a CAD part's thin walls: the tag keeps 90% of its volume in one piece, against 43% in 3 pieces at Medium. Strong is still the one for a scan that's already folded.
- **Flat base.** For a closed shape, File › Export mesh has **Flat base**, which cuts the outer layer flat at the bottom so a print stands on the bed without supports under it. **Base cut** sets how much comes off, 5 mm by default. The base is part of the watertight solid. Before, the folded brain touched the bed over 0.09 cm².
- **One piece to print.** The outer layer is one solid with no hidden cavities. Its smoothing used to close the mouths of narrow grooves and seal their insides as bubbles: the folded brain exported with 3, and a folded keychain tag with 25. Slicers print a bubble as a hidden hollow, or report it as another body. Exports stay watertight, and the uploads' rebuilds get the same fix.
- **Progress while growing.** The status line says "Growing · step 254 of 420" while it grows toward Stop at. Before, a brain showed "Contact corrected last step" for its whole run, since its folds touch in nearly every step. Contact in each step is still in Stats and the Contact overlay.
- **Space presses a button reached with Tab.** Before, Space always played or stopped growth, so a keyboard user couldn't press the focused button with it. After a mouse click, Space still plays or stops.
- On phones, a long status message wraps onto a second line. Before, it widened the playback panel past the screen and hid the Phases button and the snapshot interval.
- Switch rows, such as Add thickness, Flat base and Show in 3D view, are 40 px tall on touch screens. Before, they were 23 px.
- Simulation › Advanced › Remesh edge length goes down to 0.05 in brain mode, so Fine's 0.07 sits inside the slider. Before, the slider started at 0.09.

## 0.9.0 2026-11-10

- **Brain mode.** A **Sheet / Brain** switch in the Starting surface card. Brain mode grows a closed shape the way a brain folds:
  - the whole surface grows over a soft core, so it buckles into folds instead of inflating;
  - an outer layer rounds the ridges and closes the grooves.

  Start from the **built-in brain**, the shape from the Instagram reel, and press Play growth. It stops at step 420 with the reel's folds.
- **Upload STL in brain mode** rebuilds your STL as one smooth, closed shape at the chosen fold size, then grows it the same way. **Smoothing** (Light, Medium, Strong) sets how much it's smoothed first; Strong turns an already folded brain scan back into a smooth one. An open surface, such as a vase, is refused with a pointer to Sheet mode.
- **Fold size** (Fine, Medium, Broad) rebuilds the brain more finely or more coarsely, for more, smaller folds or fewer, wider ones.
- **Outer layer for closed shapes.** On a closed shape, Add thickness now fills the inside and adds a layer around the surface, merged where folds touch, so Export writes one watertight solid in millimeters.
  - It's built in the background when growth pauses, in a few seconds for a folded brain.
  - While growing, the view shows a quick preview.
  - Before, a closed shape could only export as it was.
- **Core** in Simulation, for any model. **Core firmness** holds the surface to a soft core under it; **Core growth** lets the core grow along with the surface. Off by default, so older projects open and grow as before.
- **Whole surface** growth layer, and a **Brain folds** preset that sets it up with the core on any shape.
- Brain models are smooth-shaded instead of showing STL facets.
- **Explore variants** can vary Core firmness. On a model with no rim it varies Bend stiffness, instead of growing four identical copies with a rim width that does nothing.
- Segmented buttons, such as Linear / Compounding and Wall side, are 40 px tall on touch screens. Before, they stayed 26 px.
- The built-in brain is based on "Brain Model" by Nevit Dilmen on NIH 3D, licensed CC BY 4.0. The credit is in the app, the README and `src/assets/brain/CREDITS.md`.

## 0.8.4 2026-11-09

- The lamp moves with the camera, so the model stays white and shaded from every side. Before, the lamp was fixed in the scene, and after orbiting halfway around, the side in view was lit only by ambient light and looked flat grey: 152 of 255 instead of 241. The view you start with looks the same as before.

## 0.8.3 2026-11-09

- The wall check no longer reports overlaps at points where a grown sheet crumples. There its faces turn more than 90° apart, so no wall direction suits them all, and the wall overlaps within its own thickness of the point, whatever the wall. Slicers merge this, but it showed as pink spots that a thinner wall couldn't remove: 114 of them on a painted vase at 0.2 mm. Folds that meet, and bends tighter than the wall, are still reported.
- The crossing message now names both causes: folds closer together, or bends tighter, than the wall is thick.

## 0.8.2 2026-11-09

- Number boxes take what you type. The text is applied on Enter or when you leave the box, and clamped to its range then. Before, each keystroke was clamped: typing 80 over 100 in Longest side gave 100, and typing 300 into a cleared Stop at step gave 1,300. This covers Longest side, Stop at step, phase steps, and layer timing.
- The default disk's solid is now its chosen longest side with the wall and rims included. Before, only the sheet was measured, so a 100 mm disk with a 5 mm wall exported 105 mm long.
- Outside and Inside keep to the same side as an STL grows. They are now worked out from the starting surface, and a nearly flat STL counts as a sheet facing up. Before, a flat STL could switch sides between pauses.
- The solid check also reports when the solid isn't closed, for an STL that pinches to a point or has faces turned inconsistently. Before, those showed as "Closed solid with no crossings."
- A rim edge on a zero-area triangle keeps its rounded edge instead of folding flat into the sheet, and zero-area triangles no longer count as crossings.
- Exactly 1,000 crossings reads as 1,000, not "more than 1,000". If the check can't run, the panel says so instead of showing "Checking the wall…" forever.
- A project file with a list where a wall side or rim edge name belongs is refused, instead of opening and leaving the page blank.

## 0.8.1 2026-11-09

- Run phases always shows each phase in the status, however short. The worker sends the page one frame at a time, so a phase of a few steps could start and end between two frames and never be shown. Each phase change is now sent on its own. This also fixes a test that failed now and then in CI.

## 0.8.0 2026-11-09

- **Wall side** under Add thickness: put the wall on both sides of the surface, all outside, or all inside, so the grown surface stays the outer face (Inside) or the inner face (Outside). On the default disk the choices are Top and Bottom. Inside and outside follow the way the surface faces, so they mean the same on an STL wound either way.
- The last export's message clears when the thickness settings change or another model is loaded, instead of describing a file made with other settings.
- Projects saved by 0.7.0 open with the wall on both sides.

## 0.7.1 2026-11-09

- Simulation › Advanced stays open while you drag Mesh detail limit. Before, raising the limit past the current vertex count folded the section shut, because it was held open only while the limit was reached. It still opens by itself when growth reaches the limit, and closes only when you close it.

## 0.7.0 2026-11-09

- **Add thickness** under File › Export mesh turns the grown sheet into a solid for printing: a wall centered on the surface, closed along every open rim, which exports watertight.
  - Wall thickness from 0.2 to 5 mm. An STL keeps its own millimeters; the default disk is scaled to a chosen longest side, 100 mm by default.
  - Rim edge: Round (half-round, like a leaf), Soft (rounded corners), or Square.
  - The 3D view shows the solid while growth is paused, with the overlay colors carried over.
  - After each change the app checks, in a background worker, whether the wall passes through itself where folds are close together, and colors those places pink.
  - The settings are saved with the project. Older projects open with thickness off.
- Uploaded STLs draw white and shaded. Before, an STL that replaced the default disk drew in flat grey with no light from the lamp, because its material kept the disk's shading.

## 0.6.1 2026-11-09

- The model is white instead of pale grey-green, in the 3D view and in the variant thumbnails. The view now uses neutral tone mapping, which keeps white white; the default made it light grey. The growth field, growth so far, and contact colors also show slightly closer to their true color.

## 0.6.0 2026-11-08

- Growth runs in a background worker, so the view, orbiting, and the controls stay smooth however long a step takes. Before, the page could only redraw between steps. In Chrome:
  - The closed SpringPot with a painted band draws 54 frames per second while it grows, instead of 8.
  - The weave vase at 4× mesh detail draws 50 to 60 frames per second up to 3,800 vertices, instead of 16.
  - The page keeps drawing at 59 frames per second during Step 10 on a 181,000-triangle STL, which used to freeze it for about 6 seconds.
- Light models play closer to the set Playback speed, because playback no longer waits for each redraw. The default disk grows about 70 steps a second instead of 40.
- Stop takes effect after the step in progress. On a dense mesh that can take a few hundred milliseconds, and the status reads Stopping… until then.
- Results are unchanged. A model handed to the worker in the middle of contact continues exactly as it would have on the page, which a new test checks.
- Painting, layer and setting changes, undo, Snapshot, scrubbing, variants, Save, and Export all work during or after playback as before.
- On very large meshes, the warning no longer says the app pauses while each step runs.

## 0.5.4 2026-11-08

- On touch screens the controls are at least 44 px tall, as in Apple's guidelines. Before, Play, Step, Reset, Phases, and Snapshot in the timeline dock were 28 to 34 px.
- On touch screens the hint under the 3D view describes gestures, such as "Drag to turn · Pinch to zoom · Two fingers to pan", instead of mouse buttons and the scroll wheel.
- On phones each bar above the 3D view stays on one line and scrolls sideways if needed, instead of wrapping over the model. On the narrowest phones the gesture hint is hidden.
- On tablets and phones the 3D view grows to fit its bars and timeline dock, which before could spill over the panels below it on a small screen.

## 0.5.3 2026-11-08

- Layer rows describe what each layer covers, such as "16% wide · 6 lobes", "Radius 20%", "70% to 100% of height", or "Not drawn yet" for a line, instead of repeating the layer's name.
- On a model without open rims, rim layers are dimmed and say "No open rims on this model".
- When an STL or project can't be opened, the message names the file and says the current model is unchanged. Old messages clear once another model or project opens.

## 0.5.2 2026-11-07

- The model no longer flashes black while it grows. Each time growth added triangles, the new mesh could be drawn once before its colors were filled in.
- The view stays smooth while growing. Playback now waits for the browser to draw a frame between batches of steps. On the weave vase at the detail limit, Chrome drew 54 frames per second instead of 14, and orbiting stays responsive.
- Growth steps are about 2.6 times faster, with identical results. The contact search reads triangles straight from the mesh, measures each nearby edge once, and skips edges that are clearly too far away. The crossing check builds triangles only for pairs that are close.

## 0.5.1 2026-11-07

- Growth Studio is online at https://gil336699.github.io/growth-studio/. Each push to `main` publishes the latest version to GitHub Pages.
- The build uses relative paths, so it works from a subfolder, another static host, or a custom domain.

## 0.5.0 2026-11-07

- New look in the style of Apple's Liquid Glass. The 3D view fills the window, and the app name, both panels, the tool bars, and the timeline float above it on translucent glass that blurs the model behind it.
- Play growth, Step, and Reset moved into the timeline dock at the bottom of the 3D view, next to the scrubber, as in a media player. The status line is there too.
- Controls follow Apple conventions: capsule buttons, segmented controls for tabs and options, sliders with a tinted track and a white knob, switches for layer visibility and Center exported mesh, and grouped lists for layers, presets, and readouts. Blue marks primary actions and current values; red stays for the growth field on the model.
- The system font replaces the downloaded web fonts.
- Light and dark mode follow the system. Reduce transparency makes the panels nearly opaque, and Increase contrast strengthens edges and secondary text.
- On narrower windows Step and Reset show only their symbols. On phones the status and the scrubber each get their own line.
- The keyboard shortcuts dialog now focuses Close instead of the first button.

## 0.4.0 2026-11-07

- Every control shows a short description on hover or keyboard focus, with its shortcut. The tooltip appears after a short pause, then right away as you move along a row of controls. It replaces the browser's slow native tooltips, which some embedded browsers don't show.
- Unavailable buttons say why: Play and Step explain what to turn on, Undo says there is nothing to undo, and Save or Export ask you to stop the simulation first.
- Readouts such as Target strain, Blocked steps, and Vertices have a dotted underline and explain themselves on hover.
- Add a layer is a row of buttons instead of a menu, and each one describes its layer type. Layer rows describe their type too.
- A quick start guide shows three steps on the first visit. Reopen it from the ? button.

## 0.3.0 2026-11-07

- New layout. The left panel has the starting surface at the top and two tabs: Growth field (layers) and Simulation. The right panel has Form, Explore (presets and variants), and File tabs. Each tab scrolls on its own, so the tabs stay in reach. Before, each panel was about 2,000 px tall.
- Tools and brush settings float over the top left of the 3D view, and appear as soon as you press B, E, or S. Color overlay, mesh view, ghost, and framing are at the top right.
- Placing a point or drawing a line shows a Done button over the 3D view. A painted layer has a Paint on model button.
- Phases open from a button in the timeline header, and Run phases is always visible there once phases exist. The 3D view is taller as a result.
- The File tab shows a dot when there are unsaved changes, and saving with ⌘S reports the result in the header.
- When Play is unavailable because nothing grows, the status says so, for example on a closed STL with no open rims.
- On tablets the 3D view takes half the screen, with both panels side by side below. On phones, display options hide while you brush.

## 0.2.3 2026-11-06

- Contact is checked only where the sheet grows, moved, or recently touched. A step on a 181,000-triangle STL dropped from 51 seconds to under a second, with the same fold spacing on the weave vase.
- STLs that cross themselves, such as several bodies exported together, explain the problem and offer Grow anyway: existing crossings and a small margin around them are left as they are, and only new crossings are blocked. The choice is saved with the project.
- STLs above 30,000 triangles show a speed warning and open on the Surface view. STLs above 500,000 triangles are refused before preparation, with advice to reduce them.
- Dialogs move focus inside, keep Tab within the dialog, and return focus to the button that opened them.
- Long layer names are cut off with an ellipsis and limited to 40 characters. The timeline readout shows the current step unless you are viewing a snapshot.

## 0.2.2 2026-11-06

- A layer that starts at a timeline step now becomes active at that step. Before, playback was unavailable at the start step and growth could not begin.
- The stop message stays visible after playback stops, instead of being replaced by contact status. Routine contact corrections no longer show as a warning.
- Presets stop at a target strain, which works on vases as well as disks. Lettuce edge notes how to get finer frills.
- Layer rows are left-aligned and show On or Off. Waves are listed only for rims that are growing. Timing curve labels are larger.
- On touch screens, one finger paints while a brush tool is active; two fingers zoom and turn.

## 0.2.1 2026-11-06

- Reset, Upload STL, Default disk, and Open project now ask in an in-app dialog, with Cancel, Save project first, and continue. Browser confirm dialogs could be blocked, which made Reset do nothing in embedded browsers.
- Save project and Export use the system save dialog where available and fall back to a download. Save project first only continues once the file is saved.
- Two settings changed in quick succession now both apply.

## 0.2.0 2026-11-06

- Growth layers replace openings and rim sources: rim (with lobes), painted, point, line, height ramp, and noise layers, each with strength, start and stop steps, and intensity keyframes. The disk and STLs use the same layers.
- Brush: paint, erase, and smooth on any surface, while growing, with size, strength, hardness, mirror or radial symmetry, pen pressure, and an on-model brush ring. Erase cancels paint first.
- Timeline: automatic and manual snapshots, scrubbing back, and branching from an earlier step. Phase recipes run grow and relax steps in order.
- Form readouts: waves per growing rim, size compared with the start, and dimensions in millimeters. Fold size sets rim width and bend together. Stop at a size, strain, or step.
- View: growth field, growth so far, and recent contact overlays, a ghost of the starting shape, and Frame model. Voronoi cells stay visible while growing.
- Presets (lettuce edge, petal, coral, collar, bloom) and Explore variants, which grows four versions in the background and continues the chosen one.
- Keyboard shortcuts, tooltips on controls, and a shortcuts panel.
- Project format version 2 with layers, paint, timeline step, brush, overlay, phases, and stop settings. Version 1 projects convert on open.

## 0.1.0 2026-11-06

- Split the disk differential growth workspace out of Growth Lab (commit `2837c65`) as a standalone app.
- Includes STL import with open-rim detection, a paint and erase growth brush, linear and compounding growth, gravity on the growth field, growth-field repel controls, a mesh detail limit, Relax only, and Voronoi and triangle views.
- Saves editable `.growthstudio.json` projects and opens Growth Lab disk projects.
- Exports OBJ and binary STL in the input coordinate frame, with an option to center the mesh.
