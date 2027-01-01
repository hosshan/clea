# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Clea is a high-performance CSV editing application for Mac, built with Tauri (Rust backend) and React (TypeScript frontend). The project aims to handle CSV files with 1M+ rows efficiently using streaming and virtual scrolling techniques.

## Commands

### Development
```bash
cd app
pnpm install        # Install dependencies

# Optional: Configure AI settings
cd src-tauri
cp .env.example .env  # Copy and edit as needed
cd ..

pnpm tauri dev      # Run development server with hot reload
```

### Build
```bash
cd app
pnpm build          # Build frontend (TypeScript check + Vite build)
pnpm tauri build    # Build release version of the app
```

### Testing
```bash
cd app
pnpm test           # Run frontend unit tests (Vitest)

cd src-tauri
cargo test          # Run Rust backend tests
cargo clippy        # Run Rust linter
cargo fmt           # Format Rust code
```

## Architecture

### Directory Structure
- `/app` - Main application directory
  - `/src` - React frontend source (TypeScript)
  - `/src-tauri` - Rust backend source (Tauri)
    - `/src/main.rs` - Entry point for Tauri application
    - `/src/launcher.rs` - Global shortcut, menu bar item, launch at login, hide/quit on close
    - `/src/window.rs` - Opening files into windows (arguments, second launch, Finder)
    - `/capabilities/default.json` - Permissions granted to the frontend
    - `/Cargo.toml` - Rust dependencies
    - `/tauri.conf.json` - Tauri configuration
  - `/dist` - Frontend build output
  - `package.json` - Frontend dependencies and scripts
  - `vite.config.ts` - Vite bundler configuration

- `/docs` - Comprehensive project documentation
  - `requirements.md` - Functional and non-functional requirements
  - `implementation-tasks.md` - 12-week development roadmap with detailed tasks
  - `technical-architecture.md` - System design and component architecture

### Key Design Patterns

1. **IPC Communication**: Frontend communicates with Rust backend via Tauri's command system
2. **Streaming Processing**: Large CSV files are processed in chunks to maintain performance
3. **Virtual Scrolling**: UI renders only visible rows for efficient memory usage
4. **Change Tracking**: Every row and column has an ID; `app/src/lib/changes.ts` compares the current data with the last saved data to show what changed. Edit data only through the store (`app/src/store/csvStore.ts`) so IDs, undo and change marks stay correct
5. **View vs. Source Rows**: While a filter is on, the row indices in the grid differ from those in the data. Store actions take view indices unless their name says `Source`
6. **Keyboard Input**: The grid keeps one hidden textarea focused so that Japanese IME input starts with the first key. Return focus with `focusGrid()` after closing menus and dialogs
7. **Metadata Sidecar**: CSV metadata stored in `.csvmeta` files alongside CSV files

### Technology Stack
- **Backend**: Rust with Tauri v2, using `csv`, `polars`, and `candle` crates
- **Frontend**: React 19 with TypeScript, Vite bundler
- **UI Components**: shadcn/ui (built on Radix UI primitives), TanStack Virtual for virtualization
- **Styling**: Tailwind CSS with design system tokens
- **State Management**: Zustand for frontend state
- **AI Features**: Candle for local inference (planned)

## UI Development Guidelines

### Component Standards
- **Use shadcn/ui components**: All new UI components should use shadcn/ui for consistency
- **Existing components**: Button, Dialog, Select, Label, Checkbox are available
- **Custom components**: Follow shadcn/ui patterns when creating new components
- **Styling**: Use Tailwind CSS classes with design system tokens (e.g., `bg-background`, `text-foreground`)

### Component Development
- Add new shadcn/ui components to `/src/components/ui/` as needed
- Maintain consistent import patterns using `@/components/ui/component-name`
- Follow shadcn/ui documentation for component APIs and styling

## Tauri Configuration Notes

- **CSP**: Currently disabled (`null`) in development
- **Allowed APIs**: Listed in `app/src-tauri/capabilities/default.json` (open/save dialogs and window title). The frontend cannot access the file system or clipboard directly; add a Rust command instead
- **Dev Server**: Runs on `http://localhost:1420`
- **Residency**: While the global shortcut is on (default `Control+Option+C`), closing the window hides it and Clea stays in the menu bar. Settings are in `~/Library/Application Support/clea/launch.json`
- **Bundle ID**: `io.hosshan.clea`

## Rust Development Guidelines

### Serde Naming Convention (CRITICAL)

**All structs and enums that are serialized to JSON MUST use `#[serde(rename_all = "camelCase")]`**

This is a critical requirement for Tauri applications:

```rust
// ✅ CORRECT
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserData {
    pub first_name: String,      // JSON: firstName
    pub user_id: String,          // JSON: userId
}

// ❌ WRONG - Missing #[serde(rename_all = "camelCase")]
#[derive(Debug, Serialize)]
pub struct UserData {
    pub first_name: String,       // JSON: first_name (breaks frontend!)
}
```

**Why this matters:**
- Tauri converts command **arguments** from snake_case to camelCase automatically
- Tauri does **NOT** convert **response** data automatically
- Frontend expects camelCase everywhere for consistency
- Missing this attribute causes runtime errors and broken functionality

**Checklist for new structs:**
- [ ] Does it implement `Serialize` or `Deserialize`?
- [ ] Will it be sent to/from the frontend?
- [ ] Have I added `#[serde(rename_all = "camelCase")]`?

See [RUST_STYLE_GUIDE.md](RUST_STYLE_GUIDE.md) for complete details.

## AI Features Configuration

AI features can be configured via environment variables in `app/src-tauri/.env`.

### Quick Setup
```bash
cd app/src-tauri
cp .env.example .env
# Edit .env to customize settings
```

### Key Configuration Options
- `AI_ENABLED` - Enable/disable AI features (default: true)
- `AI_DEBUG_MODE` - Enable debug logging (default: false)
- `AI_MAX_ROWS_PER_OPERATION` - Max rows per operation (default: 10000)
- `AI_ENABLE_ADVANCED_ANALYTICS` - Enable advanced analytics (default: false)
- `AI_ENABLE_TRANSFORMATIONS` - Enable data transformations (default: true)

For complete configuration documentation, see [AI_CONFIGURATION.md](app/src-tauri/AI_CONFIGURATION.md)