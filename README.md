# Clea - CSV Light Edit with AI

A high-performance CSV editing application for Mac, built with Tauri and React.

## Overview

Clea is a lightweight yet powerful desktop application designed to handle CSV files efficiently. Built with Rust backend (Tauri) and React frontend, it provides a smooth editing experience even with large datasets.

## Features

- **Open from Anywhere**: Press `⌃⌥C` in any app to bring Clea up, and again to hide it. The shortcut can be changed, and Clea can start at login
- **See What You Changed**: Edited cells, added rows and renamed columns are marked until you save. The Changes panel lists every change with its previous value, and each one can be reverted
- **Fast File Loading**: Efficiently load and process CSV files of various sizes
- **Intuitive Table View**: Clean, spreadsheet-like interface for viewing and editing data
- **File Information Panel**: Quick access to file metadata including row count, column count, file size, delimiter, and encoding
- **Advanced Filtering**: Apply filters to narrow down data
- **Sorting & Search**: Sort columns and search across your data
- **Data Quality Tools**: Built-in quality checks and validation rules
- **Multiple Export Formats**: Export data to CSV, TSV, Markdown tables, or JSON (array/object format)
- **Column Management**: View and manage all columns at a glance

## Screenshots

![Initial Screen](images/about_1.png)
*Initial screen with no file loaded*

![CSV Table View](images/about_2.png)
*CSV file loaded with table view and file information panel*

![Export Dialog](images/about_3.png)
*Export data in multiple formats*

## Technology Stack

- **Backend**: Rust with Tauri v2
- **Frontend**: React 19 with TypeScript
- **UI Components**: shadcn/ui
- **Styling**: Tailwind CSS

## Development

### Setup

```bash
cd app
pnpm install        # Install dependencies

# Optional: Configure AI settings
cd src-tauri
cp .env.example .env  # Copy and edit as needed
cd ../..

# Run development server
cd app
pnpm tauri dev
```

### AI Configuration

AI features can be customized via environment variables. See detailed configuration guide:
- [AI Configuration Documentation](app/src-tauri/AI_CONFIGURATION.md)
- [.env.example template](app/src-tauri/.env.example)

**Quick setup:**
```bash
cd app/src-tauri
cp .env.example .env
# Edit .env to customize AI settings
```

## Build

```bash
cd app
pnpm build          # Build frontend
pnpm tauri build    # Build release version
```

## Test

```bash
cd app
pnpm test                        # Frontend unit tests
cd src-tauri && cargo test       # Backend tests
```

## Open with the Global Shortcut

- `⌃⌥C` (Control + Option + C) shows Clea from any app. Press it again to hide it.
- While the shortcut is on, closing the window keeps Clea in the menu bar. Quit with `⌘Q` or from the menu bar.
- Change the shortcut, turn it off, or start Clea at login from **⋯ → 起動の設定** (`⌘,`).

## Keyboard Shortcuts

For a complete list of keyboard shortcuts and comparison with Google SpreadSheet and Excel, see:
- [Keyboard Shortcuts Documentation](docs/keyboard-shortcuts.md)
