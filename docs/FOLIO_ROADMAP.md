# Zagafy improvement roadmap

The sequence below follows an author from opening a book to preparing it for publication. The first five phases are on the Folio review branch. They have not been released to production.

| Phase | Area | Scope |
| --- | --- | --- |
| 1 | Visual identity | One Folio layout with Bindery by day and Lamplight at night. |
| 2 | Navigation | Writing Desk by default, bookmarks, Library, searchable tools, references and configurable startup. |
| 3 | Onboarding | Registration, blank page, guided planning or a reviewed import, then the first sentence. |
| 4 | Manuscript editor | Typography, formatting, Focus, Flow Mode and chapter order. |
| 5 | Story management | A searchable Story Index for characters, relationships, timeline events, places, world rules and the Story Bible. |
| 6 | Artificial intelligence | Assistant voice, memory, suggestions and explicit author control. |
| 7 | Writing experience | Rituals, motivation, goals, statistics and immersion. |
| 8 | Manuscript protection | Autosave, backups, history and recovery. |
| 9 | Publishing | Formatting, export and preparation for publication. |
| 10 | Mobile experience | Adaptation to phone, tablet and desktop. |
| 11 | Public website | Landing page, marketing, pricing and branding. |
| 12 | Technical quality | Performance, accessibility, reliability and testing across the product. |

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

## Next review

For Phase 6, decide what the assistant can read, what it remembers, when it should offer suggestions and how the author can review, correct or remove them. Keep changes to manuscript text and canon under the author’s control.
