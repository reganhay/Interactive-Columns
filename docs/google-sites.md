# Adding the builder to the school Google Site

The school network blocks the reganhay.com address, so the builder is pasted
into Google Sites as **embed code**. Google then hosts it, and the school
filter can't block it.

The file to paste is **`embed/embed.html`**. It's the same page as
`public/index.html`, compacted to about 41 KB. Google doesn't publish a size
limit for embed code; the tests keep the file under 50 KB.

## 1. Copy the code

1. On GitHub, open **`embed/embed.html`**.
2. Click the **Copy raw file** button (the two-squares icon above the code).

The file is a single long line. That's normal, because the spaces have been
squeezed out.

Don't open the file in a browser to copy it. A browser shows the working page,
not the code.

## 2. Paste it into the Site

1. Open the Site in edit mode and go to the page where the builder should go.
2. For the most space, add a **full-width section**: hover over the page →
   **Insert → Layouts**, or use a blank section.
3. Go to **Insert → Embed → Embed code**, paste, and click **Next → Insert**.
4. **Resize the embed box.** Drag its corner to the full width of the section
   and about **850 px** tall. When a pupil has finished, the whole timetable,
   their code and the Submit button fit in that height on a laptop or
   Chromebook.
5. Click **Publish**.

Inside the Site, the builder switches to a compact look. It has a white
background and no heading of its own, so give the Site page a title such as
"Choose your subjects".

## 3. Test it as a pupil

Use a pupil account on a school Chromebook if possible:

1. Open the published Site page.
2. Choose a year group. The page opens on **Pick subjects**:
   - Add a few courses with **+ Add a course**, including two that clash
     (for example FA Business and H Physics, which are both only in column K).
     The second should show in red with a reason, and a **Swap** offer below.
   - Add a reserve, and tap any column marked *Choose…* in the timetable.
3. Switch to **Pick columns** and build a timetable by hand with study periods,
   e.g. S5→S6: H Drama (I), H Music (K), H Apps Maths (L), N5 Biology (A),
   N5 English (D). The panel should offer **Rearrange**; press it, then
   **Undo**.
4. Click **Submit my choices**.
   - The Google Form should open in a new tab with the code filled in.
   - If it doesn't open, use **Copy** and the "open the form here" link
     instead, and tell Claude what happened.
5. Submit the form. The pupil should appear in the **Choices** tab of the
   response spreadsheet within a few seconds.

On phones, Google Sites shows the same box. The builder scrolls inside it,
with the code panel pinned to the bottom.

## Updating the builder later

Changes to the course list or the page don't reach the Site by themselves:

1. Make the change in `public/index.html`, or regenerate the data with
   `tools/xlsx_to_data.py`.
2. Rebuild the embed file. The first time only, run `cd tools && npm install`.
   Then run:

   ```
   node tools/build_embed.js
   ```
3. If the course list changed, also run `node tools/make_sheet.js` and update
   the response spreadsheet (see `docs/sheet-setup.md`).
4. In the Site, click the embed → **Edit** (pencil) → replace the code with the
   new `embed/embed.html` → **Publish**.

The test suite (`node --test 'tests/*.test.js'`) fails if `embed/embed.html`
is out of date. That way a forgotten rebuild is caught.

## Notes

- **Saved progress:** the builder normally remembers a pupil's choices if they
  leave and come back. Inside some Google Sites embeds the browser doesn't
  allow this. The builder still works there; pupils just start again if they
  reload.
- **Privacy:** the page stores nothing on any server. The only thing that
  leaves the pupil's device is the code they submit through the Google Form.
