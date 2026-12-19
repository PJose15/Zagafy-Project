# Zagafy improvement roadmap

The sequence below follows an author from opening a book to preparing it for publication. The Folio review branch includes the implementation and Phase 13 validation work. Production promotion remains on hold.

| Phase | Area | Scope |
| --- | --- | --- |
| 1 | Visual identity | One Folio layout with Bindery by day and Lamplight at night. |
| 2 | Navigation | Writing Desk by default, bookmarks, Library, searchable tools, references and configurable startup. |
| 3 | Onboarding | Registration, blank page, guided planning or a reviewed import, then the first sentence. |
| 4 | Manuscript editor | Typography, formatting, Focus, Flow Mode and chapter order. |
| 5 | Story management | A searchable Story Index for characters, relationships, timeline events, places, world rules and the Story Bible. |
| 6 | Artificial intelligence | Literary assistant, selected sources, book memory, continuity checks and on-device reading. |
| 7 | Writing experience | Optional opening and closing rituals, sound, per-book goals, rest days and a weekly Writing Map. |
| 8 | Manuscript protection | Atomic local saves, rolling backups, named versions, chapter recovery and an optional offline notebook. |
| 9 | Publishing | Book design, front and back matter, print PDF, EPUB, Word and a final review. |
| 10 | Mobile experience | Phone navigation, tablet split view, touch editing, keyboard-aware layout and Focus. |
| 11 | Public website | Welcome page, sample book tour, author letter, journal, searchable help, pricing and registration. |
| 12 | Technical quality | Performance, accessibility, manuscript reliability, privacy, security and release testing. |
| 13 | Launch validation | [Release decision](LAUNCH_VALIDATION.md), registration, sync, test payments, AI, accessible device testing, recovery and rollback. |

## Reviewing onboarding and the editor

- From the Writing Desk, type a book title and press Enter, or use Blank page without a title. Guided setup only needs a book name. A partially described character needs a name so the description can be saved. A reviewed import links to the first new chapter.
- Use **Aa** for typeface, size, line spacing, line length and spellcheck. The manuscript also offers line centering. These preferences stay in the browser, independent of the book, export and lighting.
- **Focus** hides the surrounding workspace. Toggle it with Ctrl or Command + Shift + Enter. Escape exits. The editor, selection and undo history stay in place.
- **Flow Mode** keeps its existing writing constraints and session tools. It shows plain text, preserves inline styles and paragraph alignment, and carries the cursor position between modes. Chapters with structures the plain text view cannot represent, including soft line breaks, offer Focus instead.
- The chapter selector and footer arrows navigate by chapter. The up and down controls move the whole chapter with its ID and notes. **Manage chapters** supports drag ordering and chapter details. Select a chapter title there to resume writing.
- Verify account creation separately with a configured Clerk development instance. Keyless installations offer browser-local writing and do not create accounts.

## Reviewing Phase 5

- In a manuscript, select a name or phrase of up to 160 characters and press **Alt/Option + R**. Look it up or use it to start an entry. Use **Save** to keep the entry. New entries made beside the draft are pinned to the current chapter by default. Clear the checkbox to save one without linking it.
- Try **Ctrl/Command + K** in Focus and search for a character. The result opens beside the manuscript. **Escape** closes references and returns to the insertion point. A second Escape exits Focus. An unfinished form stays available when reopened in the same chapter. Save it before leaving.
- Story notes show chapter pins separately from whole-name matches for characters, places and Story Bible titles. Matches are local suggestions. Only an author action creates a link. Changing or deleting an entry leaves the prose untouched.
- Open the **Story Index** at `/story` from the workspace to connect entries and chapters in either direction. Set trust and tension separately for each character’s perspective. Move events earlier or later without changing the order of chapters. Story time accepts dates and fictional descriptions.
- Add a place, connect a world rule and link a Story Bible entry. Follow the chapter link back to the manuscript. Check that an edit is visible in both views. Export the project from Settings and import it into a disposable book to check pins, connections and lore.

## Reviewing Phase 6

- In a manuscript, select a passage and press **Alt/Option + A**. A selection is attached for the next question. Remove it or open **Sources** to preview each record. Choosing **Add chapter references** selects nearby entries and chapter notes. Chapter prose and recent chat are separate choices. A long source is limited to its first 8,000 characters. Check the preview before sending.
- Pick **First reader**, **Editor** or **Writing coach** to guide the feedback. Compare two ideas or ask which details define the voice. An example is a one-question choice. Stop an unfinished request, dismiss a reply or copy it. The assistant cannot apply changes to the manuscript or Story Index.
- Use **Check continuity** with a proposed idea or passage and story evidence. Direct quotations in the evidence field must match the supplied source. Verify the interpretation yourself. A failed or blocked check never counts as clear.
- Review a reply as a note, edit it and decide whether to use it in future questions. You can skip active notes for one request or forget one permanently. Each book saves its own notes, reading style and last 100 chat messages. Clearing chat and forgetting notes are independent. Chat is only sent when selected, limited to 6 recent messages with up to 1,200 characters each.
- Open the full assistant at `/assistant`. **Review on this device** estimates sentence lengths and repeated openings and pairs nearby details with continuity questions. It works without Gemini. It cannot determine whether a plot point is a contradiction.
- Flow’s automatic pause prompts, personalized closing question and use of shared coaching memory are opt-in per browser. The controls are at the bottom of the assistant. Manual Flow coaching remains available on request and uses its own chapter context.

## Reviewing Phase 7

- Choose **Continue writing** for the usual bookmark, or **Begin a ritual** for a short invitation. Try Focus with silence, soft rain or distant waves. Sound is generated locally, starts only after a click and stops when the editor closes. Use **Session** to silence it without leaving Focus.
- Write a line, choose **Session** and **Finish for now**, and leave an optional note. Saving returns to the Desk. The note links to the chapter and can be cleared. Notes and practice preferences stay in this browser, outside the manuscript and assistant memory.
- Open **Writing Map** from the Desk or All tools. Choose no target, daily words, daily minutes or days per week. Rest pauses the goal display through the local day. The following day starts fresh. The separate manuscript length goal is unchanged.
- Edit in Manuscript or Flow. The first text change starts a session. Word growth is the positive net change within each session. A shorter or equal-length revision counts toward time and writing days. The clock ends at the last edit after five idle minutes or on hiding the tab. A finished session belongs to its local start date. The week runs Monday through Sunday.
- Select a day or go back a week. **All books** expands the history below the weekly page. The current book keeps its own goal and week. Quiet mode hides counts on the Desk and in the editor. Streaks, scores, milestone alerts and rating prompts are off by default. The existing achievement history is preserved.

## Reviewing Phase 8

- In Manuscript or Flow, change the text. Both use the same writer. It waits 500 ms after the last edit and schedules a save within three seconds of continuous typing. **Saved on this device** means the local database transaction committed. It makes no promise about a server copy.
- Open **Versions** from the manuscript clock icon or All tools. Use **Save a version** to name a milestone. The device retains 30 named versions and 12 automatic copies per book, in independent pools. Backups start with saved prose, then on a change after ten minutes, before chapter removal or substantial text removal and before restoring. A full pool rotates its oldest copy.
- Compare one chapter with the current draft. Restore the text alone to keep current notes and pins, or recover a missing chapter at its previous position. **Restore book** also restores the story references and assistant data in the version. Each restore first preserves the current book in the same transaction.
- Download a JSON backup for storage outside this browser. **Restore from a file** opens Settings. The file contains the book, including manuscript text and story information. It does not include previous versions, device preferences or a separate offline notebook. Keep it somewhere private.
- Try an interrupted write. When possible the browser keeps a temporary copy of unsaved changes, which can be reviewed in Versions. A stale tab can preserve its draft as a named version before loading the newest database copy. If the book cannot open, retry, download available chapters or recover a saved copy into a separate book.
- An open editor can save without a network connection. To reopen a chapter offline, expand **Offline notebook** in Versions while online. Prepare one plain-text copy per book, then open it before going offline. The notebook can be reloaded without a connection. Reconnect and add the result as a new chapter, then remove the copy when finished. Only the public notebook files are cached. Anyone with browser access can read a prepared copy.
- These safeguards depend on available browser storage. Clearing site data, deleting a project or losing a device can remove its local copies. An abrupt process or power failure before persistence can still lose recent typing. Save an external backup regularly.

## Reviewing Phase 9

- Open **Publishing** in Review & publish or All tools. The section preview scrolls through the selected text. Use the magnifier to enlarge the type or the arrows to move between sections. The preview is an approximation. Check pagination in the downloaded file.
- Choose Print PDF, EPUB or Word. Compare the Classic, Roman and Title only openings. Adjust paragraph spacing, scene separators and leading. PDF and Word offer three trim sizes, two margin widths, body size and page numbers. PDF embeds the Latin EB Garamond fonts. Word uses the installed font. Ebook readers can override typography.
- Open **Pages** and review the public title, author or pen name, and language. Choose English or Spanish for section headings and EPUB metadata. Excluding a chapter keeps it in the draft. Discarded chapters stay out. The edition follows the manuscript order. Blank front and back matter fields are omitted.
- Edition settings and matter belong to the book and travel with version history and project backups. When an author requests a file, the server receives the public metadata, edition options and selected chapter titles and text. The book export leaves out submission contact details, summaries, story notes and assistant conversations.
- **Review** blocks an empty title, empty selection or empty chapter and flags repeated titles, possible draft markers and potentially unsupported PDF characters. Select a section to preview it or follow a flagged chapter to edit the manuscript. Set a file name and download. Inspect the final proof, including paper size, margins, typography and page breaks. Supply the cover separately. Exporting does not publish anything.
- PDF contents include links and measured page references when numbering is enabled. Word includes links. EPUB retains a navigation menu when its visible contents page is off. Test the ebook in a reader at more than one size. **Pitch & submit** keeps the submission manuscript dialog, letters, marketing tools and tracker available.

## Reviewing Phase 10

- On a phone, use the bottom bar to move between Desk, Write, Story, Library and Tools. The same destinations run down the left on tablets. In Write, tap Chapters to filter by title or number, open the outline or add a chapter.
- Select a word and tap Bold. Swipe the formatting row or use its arrow to reach alignment and scene breaks. Open More for the assistant, history, chapter management, manual save, Flow and the writing session.
- Type to the bottom of a long chapter with the keyboard open. The phone formatting row moves above the keyboard. Try the em dash, undo, keyboard dismissal and typing with an external keyboard. Zooming the page should leave zoom control with the reader.
- Select a character name, tap Story and start an entry. Widen the window to at least 768 CSS pixels. The same entry should sit beside the page with edits intact. Save it and return to the draft to continue at the selected name.
- Enter Focus. Navigation and formatting step aside, with reference and exit controls still available. In Flow, check that the exit remains reachable while typing. Repeat with Lamplight, Spanish and a short landscape window.
- Browser automation emulates touch and visual viewport changes. Before a mobile release, check iPhone, iPad and Android hardware with native selection handles, predictive text, composition, floating keyboards and safe areas.

## Reviewing Phase 11

- Open **/welcome**. With accounts enabled, signed-out visitors also arrive here from **/**. Signed-in authors and installations without accounts keep their usual workspace startup. Try the light and language controls on a phone in both English and Spanish.
- Choose **Look inside** to follow *The Salt Archive* through the writing tools. Try the Story Index and move to the next section. This sample never creates a book or opens a visitor's own manuscript.
- Read the letter at **/about**, try a writing exercise at **/blog** and search **/docs** for help recovering a draft.
- Start with a blank page, a plan or a file. Switch between registration and sign-in and check that the choice follows you. Without accounts, the page explains browser storage and backups before opening the local workspace. Existing books stay intact.
- Compare monthly and yearly totals on **/pricing**. Prices, book limits and monthly AI allowances come from the app's plan definitions. Annual prices are for the whole year. Changing the billing period never starts a payment.
- Select a paid plan. With billing configured, a new author returns from registration to a review step before checkout. A paid subscriber can manage the existing subscription through the portal. Without billing, paid plans are labeled for preview and authors can still start free. Verify live provider redirects and payment configuration in a test account before release.

## Reviewing Phase 12

- Import a TXT or Markdown file and choose **Review on this device**. Rename a section and leave one unchecked. Reopen the book to verify the selected chapters and paragraph breaks. This option skips AI extraction. An account with cloud sync can still sync the resulting book.
- Open **Characters**. Use Tab to focus the character name and Enter or Space to open the dossier. Edit and delete have separate controls. On **Story Brain**, change tabs with the arrow keys and select an entry by keyboard. Test both lighting modes.
- Write in Flow, exit and reload. Use **Manuscript** to replace a phrase across chapters. Check the saved versions. In an isolated sample book restore an older JSON backup and export it again. Contact details, notes and characters omitted from the backup must stay empty.
- With test analytics enabled, accept and revoke consent while drafting. The page should stay mounted. Also check blocked storage and a second tab. Browser session recording is disabled.
- Follow the [release checks](RELEASE_CHECKS.md) and record any exceptions before promotion.
