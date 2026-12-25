# ScholarPresents

**[Download ScholarPresents](https://archivenoesis.github.io/ScholarPresents/)** · [All releases](https://github.com/archivenoesis/ScholarPresents/releases)

| Platform | Installer |
| --- | --- |
| Windows x64 | [EXE](https://github.com/archivenoesis/ScholarPresents/releases/latest/download/ScholarPresents-Setup-x64.exe) · Unsigned. You may see a publisher warning. |
| macOS, Apple silicon and Intel | [Universal DMG releases](https://github.com/archivenoesis/ScholarPresents/releases?q=macos) · Drag the app to Applications. This ad-hoc signed build lacks notarization and Gatekeeper may block it. |
| Ubuntu and Debian x64 | [DEB](https://github.com/archivenoesis/ScholarPresents/releases/download/linux-v0.7.0/ScholarPresents-Linux-x64.deb) · Open the package with your system installer. |

Each release includes an optional SHA256SUMS.txt file. Compare its SHA-256 checksum to the one calculated from your installer to check that the downloaded bytes match the release.

ScholarPresents is a local desktop app for recording narrated presentations. Put your camera anywhere on a slide, record, then jump to individual slide visits to review or cut the video.

![ScholarPresents studio with its sample deck](docs/studio.png)

## Manage projects

**Home → Storage** lists projects by disk use. It breaks down recordings, inactive takes, slide media and animations, source files and other project data. Shared recordings count once. Use **Open folder** to inspect a project. Keep its files together.

Choose **Home → New Project**, enter a name and select **Create project** for a blank workspace. It has no slides, script, media or recordings. Choose **Import deck** to add its presentation. You can close and reopen an empty project.

**Open File** on Home and **Open deck** in Studio each create a separate project, even if you choose the same file twice. Each project keeps a copy of one presentation, its own private script and slide placements, and a separate recording library. Open a project by name to return to its slides. Select **Recordings** beside the project to see its videos.

Start and stop a new recording in Studio for each separate video. To extend one video, use **Record more** in its editor. **Earlier recordings** on Home appears when you have recordings made before projects were introduced.

Use **Search projects** to filter by project name or source file. Pin frequently used projects to keep them at the top. Use **… → Open project folder** to see all the files for one presentation. **Projects folder** opens the library.

Each new project lives in a named folder under `Videos/ScholarPresents/Projects` (Movies on macOS). Duplicate names get a number. The folder includes the deck, the PowerPoint source when applicable, `slides.json` for private cues and slide layouts, slide media, recordings, takes and edit history. Version 0.4.1 projects remain in their original folders. Open them once on the original computer to save their local scripts and layouts into those folders. Back up the entire project folder with the app closed. Share exported videos separately to keep scripts and camera sources private.

Choose **… → Delete project** and confirm to move the whole project folder to the system trash. The original deck and separately saved exports stay in place.

## Record audio only

Choose **Home → Record audio**. Pick a microphone and check the level meter. Choose **Ogg Opus** for a smaller file or **WAV** for uncompressed audio. Select **Start recording** and choose where to save it. You can pause and resume. **Stop and save** finishes the audio file and shows its path on Home. This works without a project, deck or camera.

## Record a talk

Use the timer beside **Start recording** for a 3, 5 or 10 second countdown. The same setting is available for standalone audio and slide narration. If you also enable a preview, the countdown comes first. Neither the countdown nor the preview enters the recording.

Under **Camera**, choose **Border color** and adjust **Border weight**. Zero hides the border. The weight scales with output resolution. In the editor’s **Camera** tab, change the border for one clip or the whole recording. **Restore recorded border** clears the override for the selected scope.

Large PDFs load on demand. The sidebar renders thumbnails near the visible slides first. The first import of a new PowerPoint uses LibreOffice. ScholarPresents checks PPTX slide information during conversion. Importing an identical file can reuse a verified project PDF even after restarting the app. The local index stores fingerprints and project IDs for up to 32 conversions. If the source changes or the PDF is missing or modified, the app converts the deck again. Each import still creates independent copies of the deck and its media.

1. Launch **ScholarPresents**. Choose **Open File** for your presentation or **Try sample** for five example slides.
2. The camera and mic start on in Studio once you grant permission. You can switch either off for the session. Use the chevron to select an input. Speak and watch the private waveform beside the mic. The number shows peak level in dBFS. Amber means loud and red means close to clipping. Lower your input gain if you frequently see red.
3. Drag the camera to move it and use the corner handle to resize it. Open the arrow beside **Camera** and choose a shape from the grid. Studio remembers your choice of circle, oval, square, rounded square, rectangle, rounded rectangle, portrait, arch, hexagon or diamond. The same menu controls mirroring and camera resolution from 360p to 1080p. Choose 540p, 720p or 1080p recording resolution beside Float script. Actual detail depends on the webcam, slide source and PC. The handle and mic waveform stay out of your video.
4. Select **Start recording**. Navigate with the thumbnails, arrow keys, Page Up or Page Down. Home and End jump to the first and last slides. **F** toggles focus mode. **Space** pauses and resumes capture.
5. Select **Stop recording** to save the take and open the editor. Devices switch off when you enter the editor.

If an input is unavailable, check the selected device and system privacy settings for desktop apps. Then click the device button again. For a silent slides-only recording, leave both devices off.

### Use an Android phone as the live camera

In Studio, open the arrow beside **Camera** and select **Use phone camera**. The phone must appear as a webcam on the computer.

- **USB cable** works on phones with a webcam mode. Connect a USB data cable, unlock the phone and tap its USB notification. Choose **Webcam** under **Use USB for**. See [Google’s Pixel instructions](https://support.google.com/pixelcamera/answer/14274129?hl=en).
- **Wireless** uses Windows 11, Android 10 or newer, Wi-Fi and the Link to Windows app. Open **Mobile devices** in Windows Settings, link your phone and enable **Use as connected camera**. Bluetooth pairing alone is insufficient. See [Microsoft’s setup instructions](https://support.microsoft.com/en-us/windows/apps/phonelink/use-your-mobile-device-s-camera).

Select the phone in the camera list, then choose **Use camera**. If it’s missing, check the phone for a permission prompt and select **Refresh**. Check the live picture in Studio before recording. You can keep using your laptop microphone.

**Camera fit** automatically crops symmetric black side bars around a portrait picture. If the phone still has black edges, choose **Portrait phone · 9:16** or **Tall phone · 9:20**. **Full camera** turns off bar detection. Filling a wide shape crops more of the top and bottom. Pick a portrait shape to keep more of the person in view. You can also change the fit later on editable camera tracks.

## Place an image or video on a slide

1. In **Studio**, select a slide, click **Add media** and choose a PNG, JPEG, WebP or supported video. You can place multiple items on one slide.
2. Drag the item to position it. Drag any corner to scale it while keeping its proportions. Arrow keys nudge a selected item and **+** or **−** resizes it. Use the layers button beside **Add media** to select covered items, then use the item list and **Bring to front**.
3. For video, press the play button on the video to preview it. Use the speaker button to include its sound. Videos start muted. Enabled sound is mixed into the recording’s narration track. Headphones help keep the microphone from picking up the same audio twice.
4. Select **Auto** to switch to **On click** if you want to cue the video yourself. Choose **Done** before presenting. During recording, press the button on the video to play, pause, resume or replay. These choices are preserved when editing and exporting. The **Auto** setting starts playback on every visit. Pausing the whole recording also pauses playing videos. Selection borders and placement controls stay out of the recording. The camera appears above slide media.

Placements are saved locally for the project and slide number. The source deck stays unchanged. Removing an item from Studio leaves the selected source file and earlier recordings intact. Each recording has its own copies in the project assets folder. A rerecording can have a different layout from the original take. Use **Add overlay** in the editor for media with a custom timeline duration.

### Present with the slide layout locked

Press **F** for focus mode. Focus mode and native fullscreen both lock images and videos in place. You can still move and resize the camera and floating script. Use the button on each video to play, pause or replay it.

Click the video slider or drag its handle to jump forward or back. With the slider focused, use the arrow keys for smaller adjustments or **Home** and **End** to jump to either end. You can seek while the video is paused. Pausing the whole recording disables the controls until you resume. Jumps made during recording are preserved in the editor and export. The controls themselves stay private. Enlarge very small videos in Studio to reveal the slider.

Press **F** or **Escape** to leave focus mode. If the app is also in native fullscreen, exit fullscreen to edit slide media again. Recording keeps the layout locked until you stop.

## Private presenter notes

Use the play icon below the script for automatic scrolling. The slider sets the speed in pixels per second and the up arrow returns to the top. Scrolling pauses with Studio recording and starts at the top of each new slide. The controls travel with floating notes.

Open **Script** in the left sidebar. Type the current slide’s text or select **Import** for a complete script. **A−** and **A+** adjust text size. The panel follows the slide and stays available when rerecording. Leave it open before entering focus mode to read beside the slide. The panel and playback controls are excluded from the video.

With the sidebar collapsed, hover over **Float script** to read your cues. Click it to move the same script into a floating panel. Select **Dock script** to return it to the sidebar. Move it by the header, resize from the lower-right corner, and use **Opacity** to see through the background. The app remembers the size, position and opacity. Use the reset arrow to bring the panel back beside Float script. Close it with the × button. The notes change with the slide and are saved on this computer by project and slide number. Reopening the project restores them. Importing the same deck again creates a separate set. The app only captures the slide and camera canvas. Note text stays out of the recording, imported media, project JSON and exported marker file. A separate screen-sharing application can still show the panel.

### Import a script

In Studio, select **Import** beside **Script** on the left and save any of the four sample files. Replace the narration under each numbered heading. Keep **Slide 1**, **Slide 2** and so on on separate lines. Choose your script, review the matches and select **Assign to slides**. You can keep, append to or replace existing notes on matched slides. An unnumbered script needs exactly one paragraph per slide.

[Word](examples/Slide%20script.docx) · [PDF](examples/Slide%20script.pdf) · [Plain text](examples/Slide%20script.txt) · [Markdown](examples/Slide%20script.md)

Use a PDF with selectable text. For older Word .doc files, install LibreOffice or save as .docx first. Script files can be up to 32 MB.

## Edit a take

![The four-track editor with slide markers, a transition inspector and imported media](docs/editor.png)

Open **Recordings** and choose a take. The left sidebar lists slide visits, including repeated visits. Click one to jump to it. Time spent paused is excluded. Changing slides during a pause records only the slide visible on resume.

Select a slide clip and choose **Rerecord slide**, then start and stop recording. **Take history** lets you switch between versions of that visit. Use the bookmark immediately left of Delete to keep a take indefinitely.

**Take history → Duplicate take** bookmarks a copy of the selected clip and its narration edits, sharing the source footage. Edit the active clip or record another version. **Compare takes** plays two choices side by side. Choose which one to hear and use **Use A** or **Use B** to switch.

**Rerecord audio only** plays the selected slide silently while recording the microphone. It stops at the clip boundary. Stopping early leaves the rest quiet. The slide, camera, detached audio and later timings stay in place. Sound from a slide video that was originally mixed into the narration is replaced with that narration.

### Narration and captions

Open the **Audio** tab. Changes to the recording can be undone.

- **Clean up narration** reduces steady background noise and can normalize one clip or all narration toward −16 LUFS. Your clip volume, mute and fade settings still apply. Check the result by ear, especially for very short clips.
- **Find long pauses** highlights quiet intervals in the review list. Adjust the duration and threshold, listen and uncheck any deliberate pauses. **Shorten selected pauses** keeps 0.3 seconds of each and removes the extra time across all tracks, including video.
- **Captions & SRT** creates a local draft from audible narration using [Whisper Tiny](https://huggingface.co/onnx-community/whisper-tiny). Generating the first draft downloads about 44 MB of verified model files. The recording stays on your device. You can add captions manually without downloading anything. Review the text and times in seconds, then **Apply captions** to save the project preview or **Save SRT** to export a separate subtitle file. Recheck captions after changing the narration or replacing a take. Video exports have no burned-in subtitles.

### Take history and previews

**Unused, unbookmarked takes expire after three hours.** The timer starts when a take leaves the edit or you remove its bookmark while unused. Restoring it cancels the timer. Existing history gets three hours from the first time you open that recording in this version. If the app was closed, cleanup resumes when you reopen the recording or its list. Expiry also removes undo steps that would restore the expired take. The active recording, shared original WebM and assets still needed by other slides are protected.

**Record more** opens the full presentation, starting at slide 1. If prompted, choose the original deck. Choose any starting slide and navigate freely while recording. Stopping appends the whole session to your timeline. Each visit has its own take history.

In either mode, set **Preview before recording** to **3 s**, **5 s** or **10 s**, then click **Start recording**. A retake plays the end of the preceding slide, up to the length available. **Record more** plays the end of your edited timeline. You hear the edited audio and see a countdown. Recording begins automatically after playback and the preview stays out of your new take. **Record now** skips ahead. **Cancel** returns to setup. The setting starts off, is remembered on this computer and is hidden when there is no earlier footage.

For files you insert or append, set **Preview added videos** in the video inspector. Playback starts up to 3, 5 or 10 seconds before the join and continues through the first three seconds of the added video.

| Track | Editing controls |
| --- | --- |
| Video | Drag the ruler to scrub. Select a clip, split it, drag an edge inward to trim it, or delete it. Video trims and cuts close the gap on every track. Click the arrow button where two clips meet to choose Cut, Dissolve, Wipe or Push and set the duration. This also works between two imported videos. Apply a transition globally or at the end of one clip. |
| Camera | Select the camera in the preview or click its track. Use **Apply to** to change one clip or the whole recording. Choose a new shape without losing recorded camera movements. Drag to reposition and use the corner to resize. Restore the recorded placement at any time. |
| Overlay | Choose **Add overlay** for a PNG, JPEG, WebP or video. Drag it in the preview to position it. The inspector controls size, opacity, fade, volume and stacking. Drag its timeline block to change when it appears, or trim the edges. |
| Audio | Each slide visit has its own narration clip. Click the waveform under a slide to adjust the clip volume, mute, fade, trim, move, split or delete that audio independently. Use **Whole recording** for global controls. Choose **Detach audio** on an imported video to move its soundtrack to this track. |

Use the zoom buttons or slider to magnify the timeline up to 64×. Scroll over the tracks to move horizontally or hold Ctrl (⌘ on Mac) while scrolling to zoom around the pointer. **Fit timeline to window** shows the whole recording. Zoom leaves the video and export length unchanged.

The editor draws the waveform from the saved narration using the same timestamps as export. Long recordings may take a moment to show the waveform. The camera preview follows narration during playback. If voice still trails the picture in the recording, open **Audio → Voice sync** and click **Earlier** once for 50 ms. Use **Later** for a voice that arrives too soon. The slider moves in 10 ms steps up to half a second in either direction. **Reset** restores original timing.

The adjustment affects the recorded narration mix, including any slide sound captured with it, in both preview and export. It leaves imported audio tracks and source files unchanged. Speech shifted outside a recording or cut is clipped, and the opposite edge is padded with silence. Check the edges before exporting. Leave **Voice sync** at **Original** if the export already sounds right.

Press the on-video play button in the editor to play or pause the timeline with the imported clip or overlay. **Insert video** adds a full-screen clip at the playhead. Use the adjacent **Append video** button to add a file at the end. Existing material pauses and resumes after the insert. **Add overlay** puts a video over the presentation while it continues playing. The app accepts WebM, MP4, MOV and M4V containers when their codecs are supported on the system. If decoding fails, try VP8 or VP9 video with Opus audio in WebM.

To cut an interval, click **Set start**, move the playhead, select **Set end**, then choose **Cut range**. The timeline shows the edited duration and adjusted markers. The project saves automatically and retains the last 30 undo steps across sessions.

After cutting out the middle of one slide, select either remaining video piece near the cut and click **Merge** or press **M**. The two pieces become one editable clip. Playback and export skip the removed section, including its camera and sound. This also works within one inserted video. Pieces must touch and have matching settings. Separate takes keep their own histories.

**Reopen projects with merged cuts in 0.5.0 or later.** Older versions can play footage you removed because they do not recognize cuts inside a single clip.

| Key | Action |
| --- | --- |
| Space | Play or pause |
| Left and right arrows | Step by 1/24 of a second |
| Home and End | Jump to either end |
| S / Delete | Split at the playhead / remove the selected clip |
| M | Merge with the nearest matching neighbor. Video can span a cut. Audio and overlay tracks require continuous source time. |
| I / O / Esc | Set the start / end / clear the range |
| Ctrl+Z / Ctrl+Y | Undo / redo |

Choose the export resolution (540p, 720p or 1080p) and compression mode beside **Export video**. By default, export saves just the WebM video with Opus audio. Check **Markers** to also save slide times in a separate `.markers.json` file. A name collision adds a timestamp to the new marker filename. Slide markers always stay in your project.

- **WebM · Fast** uses VP8. Keep the recording resolution to copy unchanged footage at its original quality. The app renders overlays, camera adjustments, transitions and short stretches around cuts where needed. Changing the resolution or moving the camera for the whole recording requires more rendering.
- **WebM · Smaller** re-encodes the video with VP9 at your chosen resolution. It takes longer and can change fine detail. Savings depend on the footage.
- **MP4 · H.264** converts to H.264 video and AAC audio for compatibility. Conversion takes additional time and temporary disk space, and may change fine detail.

Static slides hold their picture between changes. Animated edits render at up to 24 frames per second. Both WebM modes copy the original soundtrack directly when it still matches the entire edit.

## Formats

| Source | Support |
| --- | --- |
| PDF | Rendered locally with PDF.js. Up to 500 pages and 256 MB. Remove password protection first. |
| PowerPoint | Both `.ppt` and `.pptx` need [LibreOffice](https://www.libreoffice.org/download/download-libreoffice/) installed in a standard location for your operating system. Alternatively, save a PDF in PowerPoint. Conversion uses a temporary copy and a separate LibreOffice profile with macros disabled and untrusted links blocked. |
| HTML | One nonempty `<section>` per slide, up to 200 slides and 2 MB. Headings, paragraphs, lists, emphasis, code and line breaks use the app's theme. Scripts, attributes, external resources, custom CSS and embedded media are discarded. See [the sample talk](examples/talk.html). |

### Control PowerPoint animations

For a trusted PPT or PPTX project, choose **Animations → Prepare animations** in Studio on Windows with desktop Microsoft PowerPoint installed. For projects with previously prepared videos, choose **Prepare click steps** once. ScholarPresents uses [PowerPoint’s video export](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.presentation.createvideo) on a temporary copy with macros disabled. It saves a muted MP4 per animated slide and remembers the click positions. Preparation takes time and disk space. Reopen the project to reuse these files.

Studio defaults to **On click** for slides with supported page clicks. The opening view is **Frame 1**. Effects that run together or follow one another automatically share a frame. Click the frame count below a slide thumbnail to see the previews and jump to any frame. Each slide keeps its own number, script, and place in the deck.

- Click the slide or use **→**, **↓**, **Page Down** or the next button to reveal a frame. After the final frame, advance to the next slide.
- Use **←**, **↑**, **Page Up** or the previous button to go back. From the first frame, go back to the previous slide’s last frame. Select a slide thumbnail to start at its opening view.
- Recording starts at the first frame of the selected slide. **Space** pauses or resumes recording. The editor and export follow your clicks, including backward steps and jumps, with one video and narration clip per slide visit. A single-slide retake stays on that slide.
- Choose **Animations → Automatic** to play through frames in focus mode or during recording. You still advance slides yourself. **Turn off** shows static slides and restores the original embedded video controls. Existing recordings keep their own media and timing.

PPTX decks with explicitly timed WBStep pages and matching sections already have frames and need no preparation. Ordinary sections retain their individual slides. Older recordings group consecutive steps where the app can preserve original timing, cuts and takes.

Slides with only automatic effects play automatically. Shape triggers, links, complex repeats and transitions between slides may differ from a live PowerPoint show. Newly prepared click sequences include short holds between builds, so **Automatic** may differ from rehearsed timing. PowerPoint narration and embedded videos in the animated background are muted. Added media and the camera appear on top.

### Play a video embedded in PowerPoint

Open a `.pptx` file or reopen an existing project that still has its `source.pptx` copy. ScholarPresents restores supported embedded videos on their original slides. Use the **Play** button on the video in Studio or while recording. Click again to pause. Videos start on click by default. Select a video in Studio to change its trigger, sound, position or size. The recording follows your playback timing and leaves out the controls.

The app reads embedded MP4, M4V, MOV and WebM files with supported codecs. For an older `.ppt`, save as `.pptx` with the video embedded. For online links or unsupported formats, use **Add media** with a local H.264 MP4 or WebM. PDFs contain only the rendered slide. Earlier recordings keep their original footage. Rerecord a slide to add video playback to an existing take.

By default the slide background is a static rendering, which can include a poster behind the video. PowerPoint speaker notes are excluded. Office fonts and layout can change during conversion. Review the thumbnails first. Non-widescreen pages are centered with white margins.

## Delete an entire recording

Open **Recordings** and use the trash icon beside the recording. Verify the name, date and duration, then choose **Delete recording**. The app moves the original WebM, edit history, saved takes and project assets into one folder in the system Trash or Recycle Bin. It leaves the deck, script, source media and separate exports alone. To recover a recycled project, restore its folder from the Recycle Bin and move its contents back into the ScholarPresents recordings folder.

## Local files

**Recordings → Open recordings folder** opens the current project folder. Keep each take’s original `.webm`, `.scholar.json` project, and `.assets` directory together. The original plays on its own. The assets contain clean PNGs of the slides you showed, a separate camera video, additional takes and local copies of imported clips. **The editable camera source includes the wider 4:3 crop behind the selected mask.** Share the exported video to keep those files private.

Recordings made before 0.2 can still be cut, mixed, overlaid and exported. Their webcams are already part of the original video, so repositioning them cannot reveal the missing slide pixels. The new editor preserves older cut lists on import.

The app uses WebCodecs and Mediabunny to write local video progressively. It finalizes the seek table on stop. A crash, power loss or full disk may leave an incomplete `.part` file. Keep enough free disk space for the recording and export. The app bundles FFmpeg for narration cleanup and MP4 conversion. Its build information and license files live beside the executable in `resources/media-tools`.

The Electron renderer runs sandboxed with context isolation. The preload exposes presentation and recording operations. HTTP and WebSocket requests are blocked in the app session. LibreOffice runs as a separate local process. Use trusted presentations.

## Check for updates

**Upgrading from 0.4.2 or earlier?** Install 0.5.0 once to get the new updater. Keep your existing projects in place.

Installed builds check for stable releases shortly after startup. You can also choose **Check for updates** on Home or use the circular arrows in Studio. Checks read public version and file information only. They send no decks, notes or recordings and do not request installers.

The app checks the download site's `updates.json` first. If the site is unavailable, it checks the GitHub releases API. If GitHub limits requests, the dialog shows when the app can retry the API. **Check again** can still use the site in the meantime. In version 0.7.0 and earlier, choose **Release notes** to check the published version manually if the API is unavailable.

On Windows and Debian-based Linux, select **Download update**. Close the dialog to keep working while the download runs. Reopen it to see progress or select **Restart to update** after verification. Windows can also apply a downloaded update on normal exit. Linux may ask for administrator approval. Finish recording or exporting before restarting.

Mac builds currently use ad-hoc signing. Use **Download Mac disk image** to replace the app in Applications. The updater does not downgrade preview builds.

The release workflow publishes `latest.yml` and a block map alongside the Windows EXE, and `latest-linux.yml` alongside the Linux DEB. These files belong to the updater. The app reads the feed for the exact platform tag, checks the target version and filename, and verifies the package against the SHA-512 checksum in that feed.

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

The [Windows checks](.github/workflows/windows.yml) build, install and launch the app on a disposable runner for pushes to main, pull requests and manual runs.

### Release desktop installers

Push a tag such as `v0.5.1` on the tested commit with the matching version in `package.json`. That starts three independent workflows. Each publishes as soon as its own installer passes the tests and checksum verification.

| Workflow | Release tag | Download and updater files |
| --- | --- | --- |
| [Release Windows](https://github.com/archivenoesis/ScholarPresents/actions/workflows/release-windows.yml) | `v0.5.1` | Latest EXE, block map and `latest.yml` |
| [Release macOS](https://github.com/archivenoesis/ScholarPresents/actions/workflows/release-macos.yml) | `macos-v0.5.1` | Universal DMG |
| [Release Linux](https://github.com/archivenoesis/ScholarPresents/actions/workflows/release-linux.yml) | `linux-v0.5.1` | x64 DEB and `latest-linux.yml` |

To retry just one OS, open its workflow in Actions, choose **Run workflow** on **main** and enter the original app tag (for example, `v0.5.1` for any of the three). Leave the tag blank for a test build without publishing. The macOS workflow also offers alternative runners if the default host is unavailable.

Each release includes `SHA256SUMS.txt`. Only Windows sets GitHub’s latest release. Update the versioned macOS and Linux links in `docs/index.html` and this guide as each installer becomes available.

The [Publish installer page workflow](.github/workflows/pages.yml) deploys the download page and generates `updates.json` from published GitHub releases after successful platform workflows and changes to the page or its generator on `main`. It follows GitHub's latest Windows release and the newest stable Linux and macOS versions. Installers stay in GitHub Releases.

In **Settings → Pages**, set **Source** to **GitHub Actions**. After a manual release, a withdrawn version or a failed page deployment, choose **Actions → Publish installer page → Run workflow** on `main`. Verify [updates.json](https://archivenoesis.github.io/ScholarPresents/updates.json) lists the expected tags. The previous index remains visible until a deployment succeeds.

Before public distribution, confirm the project license and publisher, configure signing if desired, and verify the installer on a clean Windows machine. Check a real webcam and microphone, a longer recording, pause and resume, playback outside the editor, and Office conversion with the fonts you use. Test without LibreOffice to confirm the PDF fallback message.

This project is currently marked `UNLICENSED`. No public source license has been selected. Bundled dependencies retain their own licenses. Browser library notices are under `vendor/licenses/` after preparation. The exact package versions and source locations are in [package-lock.json](package-lock.json).
