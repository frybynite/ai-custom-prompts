# Changelog

All notable changes to AI Custom Prompts extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [5.1.0] - 2026-12-03

### Added
- **Gemini Skill support**: added a `Gemini Skill` option to Quick Fill (`https://gemini.google.com/app#skill=<<your-skill-name>>`) while keeping `Gemini Gems` for Workspace accounts. The extension opens `https://gemini.google.com/app` cleanly and invokes `/<skill-name>` in Gemini's composer before inserting the prompt.

### Changed
- Linked actions that use a prompt from the Prompt Library no longer store a duplicate copy of the prompt text in `chrome.storage.sync`, saving sync storage quota.

### Fixed
- Removed the legacy `?fresh=<timestamp>` query parameter appended when opening tabs in `background.js`, which broke Gemini Gem URLs.

## [5.0.0] - 2026-11-27

### Added
- Prompt library. A new Prompts tab in the options sidebar holds named, reusable prompts that you can add, edit and delete.
- Each action can use a manual prompt or a prompt from the library. Editing a library prompt changes every action linked to it.
- "Add to Prompts" turns an action's manual prompt into a library prompt and links the action to it.
- "Edit in Prompts" on a linked action opens that prompt in the Prompts tab.
- The prompt details panel lists every action that uses the prompt, with links to each one.
- The library prompt preview in the action editor can be resized by dragging its corner.
- The Menus and Prompts tabs each show an unsaved-changes dot.

### Changed
- Config format is now version 4, with a `prompts` list. Older configs and imported files migrate automatically, with an empty library and all actions kept as manual prompts.
- Deleting a prompt that actions use lists those actions first. On confirm, they keep the prompt's text as a manual prompt.
- Save, Revert and Revert All cover both menus and prompts.
- The options sidebar is wider to fit the tabs.
- An action linked to a prompt that no longer exists shows "(prompt missing)" in the context menu. Clicking it, or pressing its shortcut, opens the options page on that action instead of sending anything.
- Export refuses a config with a broken prompt link. Import refuses a file with one.
- Saving shows a plain message when the config exceeds Chrome's 8 KB sync storage limit.
- The options page becomes read-only if the stored config came from a newer version of the extension.

### Upgrade notes
- Linked actions also store a copy of their prompt text, so a synced device still running 4.x keeps working. Editing a menu on a 4.x device turns that menu's linked actions back into manual prompts with the same text.

## [4.0.0] - 2026-03-02

### Added
- **Google Gemini support**: set a menu's URL to `https://gemini.google.com/app` to use standard Gemini
- **Gemini Gems support**: use `https://gemini.google.com/gem/<id>` to target a specific Gem
- **Provider config table** (`PROVIDERS`) in background.js — clean per-provider dispatch of DOM selectors and title-match strings
- `gemini.google.com/*` added to extension `host_permissions`

### Changed
- **Renamed to "AI Custom Prompts"** to reflect multi-provider support
- Options page "ChatGPT URL" field renamed to "AI Assistant URL"
- URL validation now accepts `chatgpt.com` and `gemini.google.com` domains
- Extension description updated to mention Gemini
- Tests now run in headless mode by default

## [3.2.3] - 2025-11-23

### Fixed
- **Legacy Branding Cleanup**: Removed all references to old "JobSearchExt" branding
  - Updated console log labels from `[JobSearchExt]` to `[ChatGPT-CP]` in background.js
  - Fixed context menu IDs from `jobSearchRoot` to `chatgptRoot`
  - Resolves Chrome Web Store 400 Bad Request errors during automated publishing

### Added
- **Credential Validation Script**: New `test-chrome-credentials.js` utility
  - Validates Chrome Web Store API OAuth credentials
  - Tests refresh token exchange for access tokens
  - Makes test API calls to verify authentication
  - Helps troubleshoot automated publishing issues

## [3.2.0] - 2025-11-09

### Added
- **Revert Changes Functionality**: Comprehensive ability to discard unsaved changes
  - "Revert Changes" button for current menu (visible only when menu has unsaved changes)
  - "Revert All Changes" button (visible when 2+ menus have unsaved changes)
  - Confirmation dialogs before reverting to prevent accidental data loss
  - Smart button visibility management based on dirty state
  - Comprehensive test suite with 9 new tests covering all revert scenarios

### Changed
- **ChatGPT URL Configuration**: Updated to reflect current ChatGPT ecosystem
  - Default URL changed to https://chatgpt.com (from custom GPT URL)
  - Label updated from 'Custom GPT URL' to 'ChatGPT URL'
  - Improved help text to clarify support for both chatgpt.com and custom GPT URLs
  - Removed trailing slash requirement from URL validation
  - Updated placeholder to show both URL format examples

### Improved
- User experience for managing unsaved changes with intuitive revert options
- URL configuration clarity and flexibility for both standard ChatGPT and custom GPTs
- Better feedback when users want to discard changes without saving

## [3.1.1] - 2025-11-06

### Added
- **Automated Chrome Web Store Publishing**: CI/CD workflow for extension releases
  - GitHub Actions workflow to publish extension on tag push
  - Automated testing and building before publishing
  - Automatic GitHub release creation
  - OAuth helper script for Chrome Web Store authentication

### Fixed
- Version extraction in publish workflow now uses manifest.json instead of git tags
- CI Playwright test configuration for headless Chrome testing

### Improved
- Deployment process with automated publishing pipeline
- Test reliability in CI environment with proper browser installation

## [3.1.0] - 2025-11-05

### Added
- **Clickable Extension Popup**: Extension icon now opens a popup interface
  - Displays extension icon, name, and version number
  - Quick access to Privacy Policy (opens GitHub page in new tab)
  - "Change Settings" button to open full options page
  - Version number dynamically loaded from manifest
- **Popup Tests**: Comprehensive Playwright tests for popup functionality
  - Test popup content display
  - Test settings navigation
  - Test version matching

### Improved
- User experience: Extension icon now provides quick access to information and settings
- No longer requires right-click to access options

## [3.0.0] - 2025-11-01

### Added
- **Multiple Independent Menus**: Create up to 10 separate menu configurations
  - Each menu has its own name (becomes the context menu title)
  - Each menu has its own Custom GPT URL
  - Each menu has its own Auto Submit setting
  - Each menu has its own Run All configuration
  - Each menu has its own independent list of actions
- **List + Detail UI Layout**: New sidebar design for managing multiple menus
  - Left sidebar shows all menus with selection and reordering
  - Right panel shows selected menu's configuration and actions
  - Menu counter displays "X/10 menus"
  - Add Menu button for creating new menus
- **Per-Menu Settings**: All configuration scoped to individual menus
  - GPT URL configuration per menu
  - Auto Submit toggle per menu
  - Run All feature per menu with independent shortcuts
- **Enhanced Testing**: Comprehensive Playwright test suite
  - 15+ automated tests covering core functionality
  - Smoke tests, UI tests, context menu tests, action execution tests
  - Test infrastructure for ongoing quality assurance
- **Automatic Migration**: V2 → V3 config migration on first load
  - Preserves existing menu name and settings
  - Creates single menu from V2 configuration
  - Seamless upgrade path
- **Modern UI Components**:
  - Hamburger menu with modernized modal design
  - Custom modal overlays replacing browser confirmation dialogs
  - Info icon popups for form field help text
- **Keyboard Shortcut Enhancements**:
  - Visual keyboard shortcut display with tooltips showing word versions
  - Comprehensive shortcut conflict detection system
- **Unsaved Changes Tracking**:
  - Unsaved changes indicator in menu sidebar
  - Per-menu change tracking when switching between menus
- **Debug Logging System**: Built-in debug logging for troubleshooting

### Changed
- Config structure updated to support multiple menus (V3 format)
- Global settings reduced to only `gptTitleMatch` and `clearContext`
- Context menu now shows multiple menu entries (grouped by Chrome)
- Options page redesigned with sidebar + detail panel layout
- Menu management now primary workflow in options UI
- Import/Export buttons moved to header for better accessibility

### Fixed
- Run All shortcut not working after importing V2 configuration
- V2 shortcut tooltip conversion issues on Mac
- ChatGPT prompt injection failure
- Save button not updating sidebar display (Issue #2)
- Plus icon centering in Add Menu button
- Keyboard shortcut normalization to use standard key names
- Menu order now auto-saves when reordering via drag and drop

### Breaking Changes
- Configuration structure changed from V2 to V3 format
- V2 configs automatically migrated but cannot be rolled back
- Export/import format updated to include multiple menus

### Improved
- User can now organize different GPTs into separate menus (work, personal, etc.)
- Each GPT can have its own set of actions and settings
- Better scalability for users with multiple custom GPTs
- Cleaner UI organization with sidebar navigation

## [2.2.1] - 2025-10-31

### Changed
- Import/Export button labels changed from "Import/Export JSON" to "Import/Export Settings"
- Added explanatory note "Settings are saved as .json files" positioned to the right of buttons
- Improved layout to better utilize horizontal space on desktop while maintaining mobile responsiveness

### Improved
- User-friendly terminology for non-technical users
- Clearer understanding of what import/export functionality does

## [2.2.0] - 2025-10-31

### Changed
- Prompt input field in options page changed from single-line to multiline textarea
- Textarea defaults to 2 rows and is vertically expandable for longer prompts

### Improved
- User experience when creating and editing action prompts
- Better support for complex, multi-line prompt templates

## [2.1.1] - 2025-10-26

### Added
- Config version tracking system
- Automatic configuration migration between versions
- Version field added to configuration schema

### Changed
- Improved configuration management with versioning support
- Enhanced backward compatibility for config updates

## [2.1.0] - 2025-10-25

### Changed
- Default configuration now starts empty instead of pre-populated
- Enhanced user experience for first-time setup
- Streamlined initial configuration process

### Improved
- User onboarding experience
- Configuration clarity for new users

## [2.0.3] - 2025-10-25

### Added
- Custom extension icons (16px, 24px, 48px, 128px)
- Chrome Web Store submission package
- Privacy Policy documentation (PRIVACY.md)
- Source images for icon design
- Build system organization
- Chrome Web Store screenshots

### Changed
- Extension description updated for clarity
- Rebranded to "ChatGPT Custom Prompts"

### Removed
- Personal custom prompt files (`my-custom-prompt.txt`)
- Old version history from README
- Example configuration references

## [2.0.2] - 2025-10-23

### Added
- MIT License for open source distribution
- Required field validation for action title and prompt fields

### Changed
- Notification banners now fixed to top of viewport (always visible)
- Cleaned up README documentation
- Removed "Configuration" subtitle from options page
- Updated export filename to `chatgpt-actions-config.json`

### Removed
- Upgrade guides from README
- Default configuration examples from documentation

### Fixed
- Banner positioning for better visibility during scrolling

## [2.0.1] - 2025-10-23

### Added
- Required field validation for action configuration
- Slide-down animations for better UX

### Changed
- Rebranded extension from "Job Search GPT Actions" to "ChatGPT Actions"
- Improved options page header design
- Cleaner notification banner styling
- Export filename changed to `chatgpt-actions-config.json`

### Fixed
- Notification banners now stay at top of viewport

## [2.0.0] - 2025-10-23

### Added
- **Full Configuration UI**: Options page for all settings
- **Custom Actions**: Add, edit, remove, and reorder actions without code changes
- **Custom Keyboard Shortcuts**: Assign any keyboard shortcut to any action
- **Mac Compatibility**: Keyboard shortcuts using `e.code` for cross-platform support
- **Configurable Context Menu**: Customize right-click menu title
- **Run All Actions**: Optional feature to execute all actions in parallel
  - Enable/disable toggle
  - Configurable keyboard shortcut
- **Import/Export**: Backup and share configurations via JSON
- **Dynamic Menus**: Context menus rebuild automatically from configuration
- **Parallel Tab Creation**: Run All creates tabs efficiently while preserving order
- **Keyboard Shortcut Content Script**: Page-level shortcut handling for all URLs
- **Automatic Migration**: Seamless upgrade from v1.6.0 hardcoded configuration

### Changed
- Configuration now stored in `chrome.storage.sync` instead of code
- Moved from hardcoded actions to fully dynamic system
- Improved keyboard shortcut handling for reliability

### Breaking Changes
- Configuration must be done through options page (no more code editing)
- Existing v1.6.0 users will have config automatically migrated on first run
