<div align="center">
  <img src="https://raw.githubusercontent.com/github/explore/80688e429a7d4ef2fca1e82350fe8e3517d3494d/topics/typescript/typescript.png" alt="TypeScript" width="60" />
  <img src="https://raw.githubusercontent.com/github/explore/80688e429a7d4ef2fca1e82350fe8e3517d3494d/topics/react/react.png" alt="React" width="60" />
  <h1>Titan Portfolio</h1>
  <p><strong>Personal portfolio tracker with a fantasy bank interface</strong></p>
  <p><strong>Author:</strong> Yury Mikhno</p>
</div>

<div align="center">
  
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://reactjs.org/)
[![Vite](https://img.shields.io/badge/Vite-B73BFE?style=for-the-badge&logo=vite&logoColor=FFD62E)](https://vitejs.dev/)
[![Prisma](https://img.shields.io/badge/Prisma-3982CE?style=for-the-badge&logo=Prisma&logoColor=white)](https://www.prisma.io/)
[![SQLite](https://img.shields.io/badge/SQLite-07405E?style=for-the-badge&logo=sqlite&logoColor=white)](https://www.sqlite.org/)

</div>

---

**Titan Portfolio** is a personal portfolio tracker for deposits, stocks, crypto, and other assets.

## 🚀 Quick Start

Installation and launching are maximally simplified for Windows users and take just a few clicks.

**IMPORTANT:** To install the application, you must download the `wow_metrics_windows.rar` file from the [Releases](https://github.com/Duneholy/wow-metrics/releases) section of this repository.

### 1. Installation
1. Download and extract the `wow_metrics_windows.rar` archive.
2. Double-click on **`Install wow_metrics.bat`** (the window won't close automatically; if there's an error, check `install.log`).

**Node.js** is installed automatically if it's not present on your PC (first using `winget`, then by downloading the LTS version from nodejs.org). If you encounter permission errors: right-click on **`Install wow_metrics.bat`** → **Run as administrator**.
This script will:
- Check for Node.js (and automatically attempt to install it if missing).
- Install all necessary dependencies for Frontend and Backend.
- Automatically setup and prepare the SQLite database.

*Note: If the script installed Node.js itself, you will need to close the console and run `install.bat` again.*

### 2. Launching the App
Double-click on **`Launch wow_metrics.bat`** (or the shortcut).
This script will completely hide the terminals and automatically open the application in your favorite browser (`http://localhost:5173`).

*(To completely stop the tracker, run the **`Stop wow_metrics.bat`** file).*

**`setup.bat`** (optional) — builds the production version: a single server at `http://localhost:4000` without Vite. For normal usage, `install.bat` + `Launch wow_metrics.bat` is sufficient.

### macOS

Install [Node.js 24 LTS](https://nodejs.org/en/download), which includes npm. Open Terminal in the repository root and prepare the local app once:

```sh
cp -n backend/.env.example backend/.env
(cd backend && npm ci && touch prisma/dev.db && npx prisma db push)
npm --prefix frontend ci
```

For each launch, run these commands from the repository root in two separate Terminal tabs:

| Terminal tab | Command |
| --- | --- |
| Backend | `npm --prefix backend run dev` |
| Frontend | `npm --prefix frontend run dev` |

Once both servers are running, open [Titan Portfolio](http://127.0.0.1:5173) in your browser and create a local account on your first visit. The frontend forwards API requests to the backend on port `4000`.

Keep both Terminal tabs open while you use the app. Press `Ctrl+C` in each tab to stop it. Your data is stored in `backend/prisma/dev.db`.

---

## Bank features

- Track deposits, stocks, crypto, and other assets in one portfolio.
- Record purchases, sales, and dividends where applicable.
- Review asset values and inflation-adjusted results in rubles, displayed as gold and silver coins.
- Assign an icon from the 30 original fantasy illustrations when adding or editing an asset.
- Set your CoinGecko API key and asset color thresholds in Settings.

### Upgrade an existing local database

Stop both servers and back up `backend/prisma/dev.db` before updating an earlier installation. The Bank-only schema keeps accounts, assets, transactions, and Bank settings. The command below removes obsolete tables and columns. On the first server start, retired asset icons reset to the category default. Saved coin icons are retained.

```sh
cd backend
npx prisma db push --accept-data-loss
```

---

## 🛠 Technology Stack

**Frontend:**
- **React 19** — library for building UI
- **Vite** — fast project bundler
- **TypeScript** — strict typing
- **Vanilla CSS** — completely custom styles, animations, and WoW-style cursors (no Tailwind).

**Backend:**
- **Node.js + Express** — server logic and REST API
- **Prisma ORM** — modern and safe ORM
- **SQLite** — lightweight file database (ideal for personal use)
- **Zod** — schema and data validation
- **Bcrypt / JWT** — authorization and security

---

## 🤝 Contributing
The project is under active development. If you want to contribute:
1. Fork the repository.
2. Create a branch for your feature (`git checkout -b feature/AmazingFeature`).
3. Commit the changes (`git commit -m 'Add some AmazingFeature'`).
4. Push the branch to origin (`git push origin feature/AmazingFeature`).
5. Open a Pull Request.

---

## 📄 License and Disclaimer

This project is distributed under the **MIT** license — see the [LICENSE](LICENSE) file.

World of Warcraft style visual assets: see [DISCLAIMER.md](DISCLAIMER.md) (this project is not affiliated with Blizzard Entertainment).
