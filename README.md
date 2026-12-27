<img src="docs/logo.svg" width="228" height="72" alt="OSSite">

# OSSite

An open source website builder that runs on your own computer. Drag blocks onto a page, edit the header once for the whole site, and publish it to Cloudflare Pages or any other web host.

Your site is a plain folder of files. You can read it, change it by hand, keep it in Git, and fork someone else's. OSSite works without an internet connection until you publish.

![The editor, with the list of pages, the page being edited and the blocks to add](docs/editor.png)

## Contents

- [What it does](#what-it-does)
- [Install](#install): [on your computer](#on-your-computer), [with Docker](#with-docker), [on a server](#on-a-server), [first steps](#first-steps)
- [Edit your site](#edit-your-site): [pages](#pages), [header and footer](#header-and-footer), [styles](#styles), [images](#images), [your own code](#your-own-code)
- [Your site's folder](#your-sites-folder)
- [Export it](#export-it)
- [Publish to Cloudflare Pages](#publish-to-cloudflare-pages)
- [Open it from another machine](#open-it-from-another-machine)
- [Update OSSite](#update-ossite)
- [Troubleshooting](#troubleshooting)
- [Work on it locally](#work-on-it-locally)
- [Limits](#limits)
- [License](#license)

## What it does

- Builds sites with as many pages as you like, by dragging blocks
- Shares one header and one footer between all pages, so you change them once
- Keeps links working when you rename a page, and tells you about links that lead nowhere
- Saves as you go, in files that are easy to read and compare in Git
- Shows the page as a desktop, tablet or phone does, with styles for each
- Takes your own CSS, HTML and JavaScript
- Exports a finished site that works on any web host
- Publishes to Cloudflare Pages with one button
- Loads nothing from the internet, and sends nothing about you or your site to anyone

## Install

### On your computer

You need [Node.js](https://nodejs.org) 22.9 or newer, which comes with `npm`. There's nothing else to install. On a Debian server, use [Docker](#on-a-server) instead: the Node.js that Debian comes with is too old.

1. Get OSSite:

   ```sh
   git clone https://github.com/Chupp-Development-Works/OSSite
   cd OSSite
   ```

2. Start it:

   ```sh
   npm start
   ```

3. Open <http://localhost:4400>.

OSSite makes a small site to start from, in the folder `site`. To keep your site somewhere else, or to work on another one, give it a folder:

```sh
npm start -- ../my-other-site
```

Press Ctrl+C in the terminal to stop it.

### With Docker

```sh
git clone https://github.com/Chupp-Development-Works/OSSite
cd OSSite
mkdir -p site
docker compose up -d --build
```

Then open <http://localhost:4400>. Your site is in the folder `site`. It keeps running, also after a reboot, until you run `docker compose stop`.

### On a server

This runs OSSite in Docker on a Debian or Ubuntu server, for you to open from other machines on your network. You need [Docker](https://docs.docker.com/engine/install/), and you run it as root:

```sh
git clone https://github.com/Chupp-Development-Works/OSSite
cd OSSite
bash install/docker.sh
```

It makes a password, prints the address to open, and starts by itself with the server. If the server is a Proxmox container, also turn on **Start at boot** in that container's **Options**.

### First steps

1. **Name your site.** Select **Site settings**.
2. **Change the text.** Double-click any text on the page.
3. **Add something.** Drag a block from the **Add** tab onto the page.
4. **Add a page.** Select **Add a page**. It goes in the menu too, if you leave that on.
5. **Look at it.** **Preview** opens your site in a new tab, the way visitors see it.

## Edit your site

| Tab | What you can do |
| --- | --- |
| Add | Drag sections, text, images and other blocks onto the page. |
| Style | Change the look of what you've selected. |
| Options | Choose where a link leads, or describe an image. |
| Layers | See everything on the page as a list, and select or move it there. |

Changes are saved within a second. The top bar says **Saved** when they are.

### Pages

**Page settings** has the page's name, its address and its description for search engines.

When you change the address, every link to that page on your site changes with it. Links from other websites don't, so think twice before you rename a page that's already published.

The home page always has the address `index`. A page with the address `404` is shown when someone opens a page that doesn't exist.

### Header and footer

They're on every page, and changing them on one page changes them on all of them. The menu shows visitors which page they're on.

### Styles

At the top of the **Style** tab are the names of what you've selected, such as `button`. While a name is there, your changes apply to everything with that name, on every page. To change one thing only, clear the box next to its name first.

With **Tablet** or **Phone** chosen in the top bar, your changes only apply to screens of that size and smaller.

To change the font, text color or background of the whole site, open **Layers** and select **Whole site**.

For anything the tab can't do, write your own CSS in **Site settings**. It's kept in its own file, and wins over the tab.

### Images

Drop an **Image** block on the page and choose a file. It's copied to your site's folder. Fill in **Describe it** on the **Options** tab, for people who can't see it.

### Your own code

- **On one page:** add a **Custom code** block and double-click it.
- **On every page:** use **Code for every page** in **Site settings**. This is the place for a tab icon, such as `<link rel="icon" href="assets/icon.png">`.

Code never runs in the editor, so a script can't break it or touch your files. It runs in the preview and on your website. In the preview it's closed off, so things that need cookies or storage only work once the site is exported or published.

## Your site's folder

| File | What it is |
| --- | --- |
| `site.json` | The site's name, language and list of pages |
| `pages/` | One HTML file for each page, with only that page's own content |
| `blocks/header.html`, `blocks/footer.html` | What all pages share |
| `styles.css` | The styles from the **Style** tab |
| `custom.css`, `head.html` | Your own CSS, and the code for every page |
| `assets/` | Images and other files |
| `export/` | The finished site, after you export it |

You can edit any of these by hand. If a page is open in the editor at the same time, load it again to see your change. The editor rewrites `styles.css` and drops comments from it, so keep hand-written CSS in `custom.css`.

To keep your site in Git, run `git init` in this folder. `export/` and OSSite's own notes in `.ossite/` are left out for you.

To use a site someone shared, clone it and start OSSite with its folder. Only publish it after you've looked through it, since its scripts run for your visitors.

## Export it

Select **Export files**. The finished site goes in the folder `export`, inside your site's folder. Copy what's in it to any web host.

## Publish to Cloudflare Pages

You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up). Set this up once:

1. In the Cloudflare dashboard, open **My Profile**, then **API Tokens**, and select **Create Token**.
2. Choose **Create Custom Token**. Add one permission: **Account**, **Cloudflare Pages**, **Edit**. Under **Account Resources**, pick only your own account.
3. Create the token and copy it.
4. Find your account ID. It's the 32 letters and numbers in the dashboard's address, after `dash.cloudflare.com/`.
5. In OSSite's folder, copy `.env.example` to `.env`, and fill in `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`.
6. Start OSSite again. With Docker, run `docker compose up -d`.
7. In **Site settings**, choose a name for the Cloudflare Pages project. Your address becomes that name with `.pages.dev` after it, or something close if it's taken.

Then select **Publish**. The first time, OSSite makes the project for you. If your account already has a project with that name, it asks before it replaces that website.

To use your own domain, open the project in the Cloudflare dashboard and go to **Custom domains**.

Keep the token to yourself. It stays in `.env`, which Git ignores. OSSite never puts it in your site's folder or in the browser.

## Open it from another machine

Only the machine that runs OSSite can open it, unless you set a password. Put these in `.env`, with your own values:

```sh
OSSITE_HOSTS=192.168.1.20
OSSITE_PASSWORD=at-least-12-characters
```

`OSSITE_HOSTS` is the address you type in the browser, without the port. Separate several with commas. Then add one more line:

| You run it | Line to add |
| --- | --- |
| On your computer | `OSSITE_BIND=0.0.0.0` |
| With Docker | `OSSITE_LISTEN=0.0.0.0` |

Start OSSite again, open `http://192.168.1.20:4400`, and sign in with any name and that password.

The password isn't encrypted on its way, so only do this on a network you trust. To reach it from outside, put it behind something with HTTPS and a login, such as a Cloudflare Tunnel with Cloudflare Access.

## Update OSSite

```sh
git pull
npm start
```

With Docker, run `git pull`, then `docker compose up -d --build`. On a server, run `git pull`, then `bash install/docker.sh`. Your site isn't changed.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| `npm: command not found` | Node.js isn't installed. Get it from [nodejs.org](https://nodejs.org), or use [Docker](#on-a-server). |
| "Port 4400 is in use" | Close the other program, or put `OSSITE_PORT=4401` in `.env` and open that port instead. |
| `bad option: --env-file-if-exists` | Your Node.js is too old. Install 22.9 or newer. |
| "has files in it, but no site.json" | OSSite only opens an empty folder or one it made. Choose another folder. |
| "OSSite doesn't answer to this address" | Add the address you typed to `OSSITE_HOSTS`. |
| "This page was changed somewhere else" | It's open in two tabs, or its files were changed by hand. Select **Load it again**. |
| "Cloudflare refused the token" | Check the token's permission in [step 2](#publish-to-cloudflare-pages), and that the account ID is right. |
| "is built from a Git repository" | Cloudflare doesn't take files for a project like that. Choose another project name. |
| Docker says `permission denied` | The container can't write to `site`. Run `id -u` and `id -g`, and put `OSSITE_USER=1001:1001` in `.env` with your own numbers. |
| A custom font or script doesn't show in the editor | Scripts only run in the preview. Load fonts from `custom.css`. |

## Work on it locally

```sh
npm test
```

There are no packages to install. OSSite is plain JavaScript on Node.js, and [GrapesJS](https://grapesjs.com) 0.23.9 is included in `vendor/grapesjs`. Two of its defaults are turned off in `src/editor/editor.js`: it reports usage to its makers, and it loads icons from the web.

| File | What it does |
| --- | --- |
| `src/index.js` | Reads the settings and starts the server |
| `src/server.js` | Serves the editor, and keeps other websites out |
| `src/store.js` | Reads and writes the site's folder |
| `src/links.js` | Finds and renames links between pages |
| `src/build.js` | Puts the finished site together |
| `src/publish.js` | Sends it to Cloudflare Pages |
| `src/editor/` | The editor in the browser. Add your own blocks in `blocks.js`. |
| `starter/` | The site you begin with |

## Limits

- One person at a time. A second tab can't overwrite the first, but it has to load the page again.
- Pages sit side by side, without folders, such as `example.com/about` but not `example.com/shop/prices`.
- Files can be up to 25 MB each, which is the most that Cloudflare Pages takes.
- There's no form block, since a form needs a server to receive it. You can paste one from a form service into a **Custom code** block.

## License

OSSite is open source under the [GNU Affero General Public License, version 3](LICENSE).

- **You can** use it, change it and share it for free.
- **If you change it and other people use your version,** even only over the internet, you have to offer them the source code of that version under the same license.
- **The sites you make are yours.** This license doesn't cover them.

This is a summary. The license itself is what counts.

GrapesJS is under the [BSD 3-Clause License](vendor/grapesjs/LICENSE). The font is Hanken Grotesk, under the [SIL Open Font License](src/fonts/OFL.txt). The OSSite name and logo aren't covered by these licenses. See [BRAND.md](BRAND.md). OSSite isn't affiliated with or endorsed by Cloudflare.
