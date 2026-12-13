# Np Task — Nepali Task-Earning & Promote PWA

**Np Task** is a bilingual (**English / नेपाली**) installable Progressive Web App built for Nepal. Users complete verified tasks, watch rewarded video ads, play the Tap Challenge, maintain Nepal Time (UTC+5:45) daily check-in streaks, invite friends for lifetime referral commissions, deposit NPR to their Promote Wallet via eSewa / Khalti QR to promote links, and withdraw earnings directly to **eSewa** or **Khalti**.

---

## Tech Stack & Connected Services

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Motion
- **PWA:** `vite-plugin-pwa` (Workbox service worker, standalone mobile install, custom circular icons)
- **Backend / Database:** Firebase Auth (Google Sign-In), Cloud Firestore, Firebase Storage
- **Screenshot Proof Hosting:** ImgBB (`VITE_IMGBB_API_KEY` or configurable in **Admin → Settings → Storage & ImgBB**)
- **Hosting:** Ready for **GitHub + Vercel** (`vercel.json` included)

---

## 1. Push Full Codebase to a Public GitHub Repository

> **Why did only `README.md` upload earlier?**
> When creating a new GitHub repo with "Add a README file" checked, or uploading only one file through the browser, GitHub only holds `README.md`. Follow the steps below to push **all folders and files** (`src/`, `public/`, `index.html`, `package.json`, `vercel.json`, `vite.config.ts`, `firebase-applet-config.json`, etc.).

```bash
# 1. Unzip or open the project root folder in terminal
cd np-task

# 2. Initialize Git and stage ALL project files (ignored folders like node_modules/dist are skipped automatically)
git init
git add .
git commit -m "Deploy Np Task full PWA codebase"

# 3. Link your public GitHub repository and push
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
git push -u origin main --force
```

*(If uploading via GitHub Web UI: open your repo → **Add file → Upload files**, and drag **all files and folders inside the extracted project root** except `node_modules` and `dist`.)*

---

## 2. Deploy to Vercel (Free HTTPS Hosting + Smooth Ads + PWA Install)

1. Go to [vercel.com](https://vercel.com) → **Add New → Project** → Import your GitHub repository.
2. Vercel auto-detects **Vite**:
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. *(Optional)* Under **Environment Variables**, add:
   - `VITE_IMGBB_API_KEY` = your ImgBB API key (also editable anytime in **Admin → Settings → Storage & ImgBB**).
4. Click **Deploy**.
5. **CRITICAL — Enable Google Login on Your Vercel Domain:**
   - Open [Firebase Console](https://console.firebase.google.com) → select project **`nimble-world-r7c1c`**.
   - Go to **Authentication → Settings → Authorized domains → Add domain**.
   - Add your live Vercel domain (for example: `your-app.vercel.app` and any custom domain).

---

## 3. Admin Typography & Customization

- Sign in as an Admin and open **Admin → Settings → Branding & Links**.
- Switch live between **8 curated free online Google Fonts** (*Plus Jakarta Sans, Outfit, Manrope, DM Sans, Bricolage Grotesque, Poppins, Mukta, Hind*) with instant English & नेपाली preview for all users.

---

## 4. Install as a Mobile App (PWA)

### Android (Chrome / Edge)
1. Open the live Vercel HTTPS link in Chrome.
2. Tap the **Install** button in the top bar / menu / prompt, or open Chrome **⋮ menu → Install app / Add to Home screen**.
3. Confirm to launch **Np Task** full-screen with its circular icon.

### iPhone / iPad (Safari)
1. Open the live Vercel HTTPS link in Safari.
2. Tap **Share (`□↑`) → Add to Home Screen → Add**.
