# ScholarPresents

**[Download the Windows x64 installer](https://github.com/archivenoesis/ScholarPresents/releases/latest/download/ScholarPresents-Setup-x64.exe)** · [Release notes and SHA-256 checksum](https://github.com/archivenoesis/ScholarPresents/releases/latest)

Open the downloaded EXE to install. This build is unsigned, so Windows may display a publisher warning.

ScholarPresents is a local Windows x64 app for recording narrated presentations. Put your camera anywhere on a slide, record, then jump to individual slide visits to review or cut the video.

![ScholarPresents studio with its sample deck](docs/studio.png)

## Record a talk

1. Launch **ScholarPresents**. Try the five-slide sample or choose **Open deck**.
2. Click **Mic off** to enable narration. Use the chevron to select an input and check its meter. The camera and mic start off, and you can toggle either during a take.
3. Click **Camera off** to enable video. Drag the camera to move it and use the corner handle to resize it. Choose a circle, square, rectangle, rounded rectangle or portrait crop and set mirroring in the camera menu. Select a camera resolution from 360p to 1080p. Choose 540p, 720p or 1080p recording resolution beside Notes. Actual detail depends on the webcam, slide source and PC. The handle stays out of your video.
4. Select **Start recording**. Navigate with the thumbnails, arrow keys, Page Up or Page Down. Home and End jump to the first and last slides. **F** toggles focus mode. **Space** pauses and resumes capture.
5. Select **Stop recording** to save the take and open the editor. Devices switch off when you enter the editor.

If an input is unavailable, check the selected device and Windows privacy settings for desktop apps. Then click the device button again. For a silent slides-only recording, leave both devices off.

## Place an image or video on a slide

1. In **Studio**, select a slide, click **Add media** and choose a PNG, JPEG, WebP or supported video. You can place multiple items on one slide.
2. Drag the item to position it. Drag any corner to scale it while keeping its proportions. Arrow keys nudge a selected item and **+** or **−** resizes it. Use the layers button beside **Add media** to select covered items, then use the item list and **Bring to front**.
3. For video, press the play button on the video to preview it. Use the speaker button to include its sound. Videos start muted. Enabled sound is mixed into the recording’s narration track. Headphones help keep the microphone from picking up the same audio twice.
4. Select **Auto** to switch to **On click** if you want to cue the video yourself. Choose **Done** before presenting. During recording, press the button on the video to play, pause, resume or replay. These choices are preserved when editing and exporting. The **Auto** setting starts playback on every visit. Pausing the whole recording also pauses playing videos. Selection borders and placement controls stay out of the recording. The camera appears above slide media.

Placements are saved locally for the deck path and slide number. The source deck stays unchanged. Removing an item from Studio leaves the selected source file and earlier recordings intact. Each recording has its own copies in the project assets folder. A rerecording can have a different layout from the original take. Use **Add overlay** in the editor for media with a custom timeline duration.

## Private presenter notes

Open **Script** in the left sidebar. Type the current slide’s text or select **Import** for a complete script. **A−** and **A+** adjust text size. The panel follows the slide and stays available when rerecording. Leave it open before entering focus mode to read beside the slide. The panel and playback controls are excluded from the video.

The floating Notes panel uses the same text. Hover over **Notes** in the studio or editor. Click to pin the panel. Move it by the header, resize from the lower-right corner, and use **Opacity** to see through the background. The app remembers the size, position and opacity. Use the reset arrow to bring the panel back beside Notes. Close it with the × button. The notes change with the slide and are saved on this computer by deck path and slide number. Reopening the same file restores them. Moving the file to a different path creates a separate set. The app only captures the slide and camera canvas. Note text stays out of the recording, imported media, project JSON and exported marker file. A separate screen-sharing application can still show the panel.

### Import a script

In Studio, select **Import** beside **Script** on the left and save any of the four sample files. Replace the narration under each numbered heading. Keep **Slide 1**, **Slide 2** and so on on separate lines. Choose your script, review the matches and select **Assign to slides**. You can keep, append to or replace existing notes on matched slides. An unnumbered script needs exactly one paragraph per slide.

[Word](examples/Slide%20script.docx) · [PDF](examples/Slide%20script.pdf) · [Plain text](examples/Slide%20script.txt) · [Markdown](examples/Slide%20script.md)

Use a PDF with selectable text. For older Word .doc files, install LibreOffice or save as .docx first. Script files can be up to 32 MB.

## Edit a take

![The four-track editor with slide markers, a transition inspector and imported media](docs/editor.png)

Open **Recordings** and choose a take. The left sidebar lists slide visits, including repeated visits. Click one to jump to it. Time spent paused is excluded. Changing slides during a pause records only the slide visible on resume.

Select a slide clip and choose **Rerecord slide**. Turn on the mic or camera if needed, then start and stop recording. **Take history** lets you switch between the original and later versions of that slide visit. History is saved separately from undo. Switch away from a take before deleting it. Removing the original from history keeps the shared source WebM used by other slides. **Record more** appends a new recording of the selected slide to the end.

| Track | Editing controls |
| --- | --- |
| Video | Drag the ruler to scrub. Select a clip, split it, drag an edge inward to trim it, or delete it. Video trims and cuts close the gap on every track. Click the arrow button where two clips meet to choose Cut, Dissolve, Wipe or Push and set the duration. This also works between two imported videos. Apply a transition globally or at the end of one clip. |
| Camera | Select the camera in the preview or click its track. Drag to reposition and use the corner to resize. Choose the shape, mirroring and visibility for a clip or the whole recording. Restore the recorded placement at any time. |
| Overlay | Choose **Add overlay** for a PNG, JPEG, WebP or video. Drag it in the preview to position it. The inspector controls size, opacity, fade, volume and stacking. Drag its timeline block to change when it appears, or trim the edges. |
| Audio | Adjust narration volume, mute narration, silence a selected interval, or split, move, trim, fade and delete audio independently. Select an imported video and choose **Detach audio** to move its soundtrack to this track. |

Press the on-video play button in the editor to play or pause the timeline with the imported clip or overlay. **Insert video** adds a full-screen clip at the playhead. Use the adjacent **Append video** button to add a file at the end. Existing material pauses and resumes after the insert. **Add overlay** puts a video over the presentation while it continues playing. The app accepts WebM, MP4, MOV and M4V containers when their codecs are supported on the system. If decoding fails, try VP8 or VP9 video with Opus audio in WebM.

To cut an interval, click **Set start**, move the playhead, select **Set end**, then choose **Cut range**. The timeline shows the edited duration and adjusted markers. The project saves automatically and retains the last 30 undo steps across sessions.

| Key | Action |
| --- | --- |
| Space | Play or pause |
| Left and right arrows | Step by 1/24 of a second |
| Home and End | Jump to either end |
| S / Delete | Split at the playhead / remove the selected clip |
| I / O / Esc | Set the start / end / clear the range |
| Ctrl+Z / Ctrl+Y | Undo / redo |

Choose the export resolution (540p, 720p or 1080p) beside **Export video**. Export writes a WebM with VP8 video, Opus audio and a separate `.markers.json` file with adjusted slide times in seconds. Unedited exports at the original resolution copy the original video. Edited exports use a background worker and render at 24 fps. A name collision with an existing marker file adds a timestamp to the new marker filename.

## Formats

| Source | Support |
| --- | --- |
| PDF | Rendered locally with PDF.js. Up to 500 pages and 256 MB. Remove password protection first. |
| PowerPoint | Both `.ppt` and `.pptx` need [LibreOffice](https://www.libreoffice.org/download/download-libreoffice/) installed in a standard Windows Program Files folder. Alternatively, save a PDF in PowerPoint. Conversion uses a temporary copy and a separate LibreOffice profile with macros disabled and untrusted links blocked. |
| HTML | One nonempty `<section>` per slide, up to 200 slides and 2 MB. Headings, paragraphs, lists, emphasis, code and line breaks use the app's theme. Scripts, attributes, external resources, custom CSS and embedded media are discarded. See [the sample talk](examples/talk.html). |

Imported slides are static. PowerPoint animations, transitions, speaker notes and embedded media are excluded. Use the editor for transitions and media, and the Notes panel for private cues. Office fonts and layout can change during conversion. Review the thumbnails first. Non-widescreen pages are centered with white margins.

## Delete an entire recording

Open **Recordings** and use the trash icon beside the recording. Verify the name, date and duration, then choose **Delete recording**. The app moves the original WebM, edit history, saved takes and project assets into one folder in the Windows Recycle Bin. It leaves the deck, script, source media and separate exports alone. To recover a recycled project, restore its folder from the Recycle Bin and move its contents back into the ScholarPresents recordings folder.

## Local files

**Recordings → Open recordings folder** opens the ScholarPresents folder in the Windows Videos library. Keep each take’s original `.webm`, `.scholar.json` project, and `.assets` directory together. The original plays on its own. The assets contain clean PNGs of the slides you showed, a separate camera video, additional takes and local copies of imported clips. **The editable camera source includes the wider 4:3 crop behind the selected mask.** Share the exported video to keep those files private.

Recordings made before 0.2 can still be cut, mixed, overlaid and exported. Their webcams are already part of the original video, so repositioning them cannot reveal the missing slide pixels. The new editor preserves older cut lists on import.

The app uses WebCodecs and Mediabunny to write local video progressively. It finalizes the seek table on stop. A crash, power loss or full disk may leave an incomplete `.part` file. Keep enough free disk space for the recording and export. FFmpeg is unnecessary for normal use.

The Electron renderer runs sandboxed with context isolation. The preload exposes presentation and recording operations. HTTP and WebSocket requests are blocked in the app session. LibreOffice runs as a separate local process. Use trusted presentations.

## Check for updates

Select **Check for updates** beside the app name. On smaller screens use the circular arrows icon. This manual check requests the latest public ScholarPresents release from GitHub. It sends no decks, notes or recordings. If a newer stable release has a Windows installer, **Download installer** opens its GitHub download in your browser. Close the app and run the downloaded installer when ready. Preview builds can be ahead of the public release.

## Develop on Windows

Install 64-bit Node.js 24 and npm. Run these commands from this directory in PowerShell.

```powershell
npm.cmd ci
npm.cmd start
```

The first run may download Electron. Preparation copies the browser libraries, font and license files into `vendor/` and generates the sample PDF and icon locally. These generated assets are ignored by Git.

| Command | What it checks |
| --- | --- |
| `npm.cmd test` | Recording clock, camera bounds, repeat visits, cut merging, trim offsets and marker remapping |
| `npm.cmd run test:app` | Recording and editing with simulated devices and a temporary library under `test-results/`. Checks camera restoration, layers, insert timing, transitions, private notes, script templates, take history, slide media, offline and available update states, Full HD export and legacy projects. Generates both PowerPoint fixtures when 64-bit LibreOffice is installed. |
| `npm.cmd run build` | Creates the unsigned NSIS installer and unpacked app in `dist/` |
| `node tests/packaged.cjs` | Launches the packaged app and tests its preload, PDF renderer and keyboard navigation |

## Release checks

The [Windows workflow](.github/workflows/windows.yml) builds and tests pushes to main, pull requests and manual runs. It also installs and launches the installer on the disposable runner. Publish the Windows installer as `ScholarPresents-Setup-x64.exe` with `SHA256SUMS.txt` in the GitHub release. The download page in `docs/` always links to the latest published assets.

The [Publish installer page workflow](.github/workflows/pages.yml) deploys the static download page and logo through GitHub Actions when the page or workflow changes on `main`. In **Settings → Pages**, set **Source** to **GitHub Actions**. To deploy manually, choose **Actions → Publish installer page → Run workflow** on `main`. The installer stays in GitHub Releases.

Before public distribution, confirm the project license and publisher, configure signing if desired, and verify the installer on a clean Windows machine. Check a real webcam and microphone, a longer recording, pause and resume, playback outside the editor, and Office conversion with the fonts you use. Test without LibreOffice to confirm the PDF fallback message.

This project is currently marked `UNLICENSED`. No public source license has been selected. Bundled dependencies retain their own licenses. Browser library notices are under `vendor/licenses/` after preparation. The exact package versions and source locations are in [package-lock.json](package-lock.json).
