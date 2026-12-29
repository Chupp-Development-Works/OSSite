<img src="docs/icon.svg" width="88" height="88" alt="">

# OSSite

An open source website builder that runs on your own computer. Drag blocks onto a page, edit the header once for the whole site, and publish it to Cloudflare Pages or any other web host.

Make as many sites as you like. Each one is a plain folder of files. You can read it, change it by hand, keep it in Git, and fork someone else's. OSSite works without an internet connection until you publish.

![A demo of OSSite: a site is opened, its heading is changed, a picture goes behind the first section, an image is dragged in, the colors and font change, and it's shown on a phone and in a dark theme](docs/demo.gif)

## Contents

- [What it does](#what-it-does)
- [Install](#install): [on your computer](#on-your-computer), [with Docker](#with-docker), [on a server](#on-a-server), [first steps](#first-steps)
- [Your sites](#your-sites): [brands](#brands)
- [Edit your site](#edit-your-site): [build a page](#build-a-page), [select several things](#select-several-things), [copy and paste](#copy-and-paste), [branding](#branding), [images](#images), [dark and light theme](#dark-and-light-theme), [pages](#pages), [menu](#menu), [header and footer](#header-and-footer), [styles](#styles), [your own code](#your-own-code)
- [Your site's folder](#your-sites-folder)
- [Export it](#export-it)
- [Publish to Cloudflare Pages](#publish-to-cloudflare-pages)
- [Open it from another machine](#open-it-from-another-machine)
- [Sign-in](#sign-in): [Cloudflare](#cloudflare), [people](#people), [Google](#google), [Discord](#discord), [no sign-in](#no-sign-in)
- [Update OSSite](#update-ossite)
- [Troubleshooting](#troubleshooting)
- [Work on it locally](#work-on-it-locally)
- [Limits](#limits)
- [License](#license)

## What it does

- Holds as many sites as you like, in groups, with brands they can share
- Gives you layouts and elements to build your own pages from, and finished sections if you want them
- Lists your projects, typed in by hand or brought in from GitHub
- Lets you put things anywhere on the page, and they snap to a grid of 12 steps
- Lets you drag the edge of columns, pictures and sections to size them
- Saves your own sections, to use them again on other pages
- Makes menus with dropdowns, which fold behind a button on phones
- Builds sites with as many pages as you like, by clicking or dragging blocks
- Changes your logo, colors and fonts for the whole site in one place
- Shares one header and one footer between all pages, so you change them once
- Keeps links working when you rename a page, and tells you about links that lead nowhere
- Saves as you go, in files that are easy to read and compare in Git
- Shows the page as a desktop, tablet or phone does, with styles for each
- Lets you edit the HTML of anything, and takes your own CSS and JavaScript
- Exports a finished site that works on any web host
- Publishes to Cloudflare Pages with one button
- Gives your sites a dark and a light theme, made from your own colors
- Lets you invite people, who sign in with Cloudflare, Google, Discord or a password
- Loads nothing from the internet, and sends nothing about you or your site to anyone. There are two exceptions, and you decide about both: when you get your projects from GitHub, and [once a day to look for a new version](#update-ossite).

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

Select **New site** to begin. Your sites are in the folder `sites`, one folder each. To also work on a site that's somewhere else, give OSSite its folder:

```sh
npm start -- ../my-other-site
```

Press Ctrl+C in the terminal to stop it.

### With Docker

```sh
git clone https://github.com/Chupp-Development-Works/OSSite
cd OSSite
mkdir -p site sites data
docker compose up -d --build
```

Then open <http://localhost:4400>. Your sites are in the folder `sites`. It keeps running, also after a reboot, until you run `docker compose stop`.

### On a server

This runs OSSite in Docker on a Debian or Ubuntu server, for you to open from other machines on your network. You need [Docker](https://docs.docker.com/engine/install/), and you run it as root:

```sh
git clone https://github.com/Chupp-Development-Works/OSSite
cd OSSite
bash install/docker.sh
```

It makes a password, prints the address to open, and starts by itself with the server. If the server is a Proxmox container, also turn on **Start at boot** in that container's **Options**.

### First steps

1. **Make a site.** Select **New site** and give it a name.
2. **Make it yours.** **Branding** has your site's name, logo, favicon, colors and fonts.
3. **Change the text.** Double-click any text on the page.
4. **Add something.** On the **Add** tab, click a layout such as **Two columns**, and then what goes in it.
5. **Add a page.** Select **Add** next to **Pages**. It goes in the menu too, if you leave that on.
6. **Look at it.** **Preview** opens your site in a new tab, the way visitors see it.

## Your sites

OSSite opens with all your sites. Select one to work on it, and **All sites** at the top left to come back. The dots under a site have the rest:

- **Settings** has its name and its group. A group is for sites that belong together. Each group gets its own place in the sidebar.
- **Make a copy** makes a new site from it. The copy isn't published, and has no web address yet.
- **Delete** moves it to **Deleted** in the sidebar. You can put it back from there, or delete it for good. If it's published, the website stays on the internet until you [take it offline](#publish-to-cloudflare-pages).

All sites use the same Cloudflare account and the same sign-in, so everyone who can sign in can edit all of them. See [People](#people).

### Brands

A brand is a logo and favicon with their colors, fonts and sizes. To make one, open a site, go to **Branding** and select **Save as a brand**. To use it on another site, choose it at the top of **Branding** there and select **Save**. You can also choose one when you make a new site.

Each site gets a copy of the brand. If you change the brand later, choose it again on the sites that should change too. To change a brand, save it again under the same name.

## Edit your site

![The editor, with the list of pages, the page being edited and the blocks to add](docs/editor.png)

| Tab | What you can do |
| --- | --- |
| Add | Click a block to add it after what you've selected, or drag it onto the page. |
| Style | Change the look of what you've selected. |
| Options | Choose where a link leads, describe an image, or edit the HTML of what you've selected. |
| Layers | See everything on the page as a list, and select or move it there. |

Changes are saved within a second. The top bar says **Saved** when they are.

**Undo** has one memory for the whole site, with the last 200 changes. If the last one was on another page, **Undo** opens that page and takes it back there. Each site has its own, and it starts over when you load the site again.

### Build a page

A page is made of sections, one under the other. Each has a layout with one or more columns.

1. Click a layout on the **Add** tab. It goes under the section you've selected.
2. Click an element, such as **Heading** or **Image**. It goes in the first empty column, or after what you've selected. You can also drag it.
3. To fill another column, select that column first.

To put something exactly where you want it, drag it there. That goes for blocks from the **Add** tab and for what's on the page already. A grid of 12 steps shows up, and an orange box shows where it lands:

- in the empty space beside something, at the step you point at
- between two things, in a row of its own
- at the left or right edge of a column, as a new column there
- inside a column, above or below what's in it
- beside something in a column or a box, such as a name next to its logo

Press Escape to put it back. Without dragging, select something and choose **Put something beside it** in its toolbar, then click a block. On phones, everything in a row goes under each other, from left to right. Rows of four or more go two by two on tablets.

**Outlines** in the top bar shows where every section, column and element is. Select a name to select its section. Only you see them.

Select a section to move it up or down, copy it, or add an empty one below it.

If you'd rather start from something finished, open **Ready-made** at the bottom of the **Add** tab. **Ready-made pages**, under it, fills a whole page. The words, numbers and prices in them are only examples, so replace all of them before you publish.

### Select several things

Hold Shift and click to select more than one thing. They can be anywhere on the page, also in different sections. Click one again to take it off. For whole sections, click their labels.

The choices on the **Style** tab then change all of them, and so do the buttons for text size, **Duplicate** and **Delete**. The tab only shows choices that all of them have. Dragging moves only the one you hold.

### Copy and paste

Select something and press Ctrl+C to copy it, Ctrl+X to cut it, or Ctrl+D to duplicate it. On a Mac, use Command. Ctrl+V pastes it after what's selected. The same choices are behind the right mouse button. It also works with [several things at once](#select-several-things).

- **On another page or site:** what you copied comes with its own styles and images. Colors and fonts that belong to the site as a whole are those of the site you paste on. It works between the sites in one OSSite, also in different tabs.
- **Text from elsewhere:** headings, lists, links, bold and italic come along. Fonts, sizes and colors don't, so it looks like the rest of your site.
- **Screenshots and images:** they're added to the site's [images](#images). An empty image that's selected gets the picture.

### Sizes

Select something, and drag the handle on its left or right edge. It moves over the same 12 steps, and columns that touch share their edge. Sections have a handle for the room in them, and pictures have one in the corner for their own size. For text, the toolbar has a small and a big **A**. What you change on a wide screen gets a fitting size on phones.

To let one section use the whole page, select it and choose **Content width** on the **Style** tab. **Branding** has sizes for the whole site: the text, how wide pages are, and how round buttons are. **Menu** has how tall the header is.

### Projects

The **Projects** block lists what you've made, as cards, wide rows or a short list. To fill it, type your name on GitHub and select **Get projects**, or add them one by one. Only public projects that aren't forks come in. Select the list and **Edit the projects** in its toolbar to change it later.

Projects from GitHub are copied to your page once. When something changes on GitHub, get them again or change it by hand. Ones that are in the list already are left alone.

### Use your own sections again

Select a section and **Save to use again** in its toolbar. It's then on the **Add** tab, under **Saved**. To start a whole page from another, choose the page under **A copy of** when you add one. A copy is separate, so changing it leaves the first one alone.

### Branding

**Branding** has your site's name, logo, favicon, colors, fonts and sizes. The favicon is the small icon in the browser tab. The colors apply to every page. Pick a set, or choose your own five, and the rest are mixed from them.

The font Hanken Grotesk is copied to your site's folder when you choose it, with its license. The other fonts are ones that visitors already have, so nothing is loaded from another website.

### Images

Drop an **Image** block on the page and choose a file. It's copied to your site's folder. The **Options** tab has the rest:

- **Choose a picture** takes another one.
- **Describe it** is for people who can't see it.
- **Goes to when clicked** makes it a link, to a page or any address.

JPEG and PNG pictures larger than 2400 pixels get smaller when you add them, and so do JPEGs of more than about 700 KB. That keeps your pages fast, and leaves out where a photo was taken. Your own file stays as it is. Until you choose a picture, the empty spot isn't on your website.

**Images**, in the sidebar, has every image you've added to this site, with its size and the places that use it. Select a page's name to go there. Add images with the button, or drop them on the window. The dots under an image have the rest:

- **Replace** puts another image in its place, everywhere it's used.
- **Rename** changes its file name, and everything that uses it follows along.
- **Download** gives you the file.
- **Delete** only works for an image that isn't used. **Not used** lists those, and can delete all of them at once.

Replacing and deleting can't be undone.

### Dark and light theme

**Dark and light theme**, under **Branding**, gives a site a second set of colors. A light site gets a dark theme, and a dark one gets a light theme.

- **As the visitor's device is set** shows the one that someone's phone or computer asks for.
- **As the device is set, with a button to switch** also puts a button in the header, and remembers what they choose.

The second theme is made from your own colors each time you publish, so there's nothing to keep up to date. These stay the way they are:

- images, and sections with a picture behind them
- buttons and boxes in a strong color, such as orange or blue
- colors you wrote in the HTML of a page itself, and CSS of your own that already has `prefers-color-scheme` in it

The editor shows your own colors. **Preview** shows the theme that your device is set to. A dark logo without a background is hard to see on a dark page, so use one that works on both.

### Pages

**Page settings**, next to the page's name at the top, has its name, address, folder and its description for search engines.

When you change the address, every link to that page on your site changes with it. Links from other websites don't, so think twice before you rename a page that's already published.

Pages in the same **folder** go together in the list, and in a dropdown in the menu. A folder only sorts your pages. It isn't part of their address.

To link to a place on a page, select that section and give it a name on the **Options** tab, such as `prices`. Address fields then offer `index.html#prices`, also in the menu. The page scrolls there smoothly, unless you turn that off in **Site settings** or a visitor's device asks for less movement.

The home page always has the address `index`. A page with the address `404` is shown when someone opens a page that doesn't exist.

### Menu

**Menu** has the links at the top of every page. You can add links and dropdowns, put them in order, and show one as a button. To keep the whole header in place while people scroll, select the header and use the lock in its toolbar.

On phones, the menu folds behind a button. If your site is from before version 0.3, open **Menu** and select **Save** once to get that.

### Header and footer

They're on every page, and changing them on one page changes them on all of them. The menu shows visitors which page they're on.

If you delete everything in one of them, the editor shows where it was. Click there to bring the standard one back.

### Styles

Select something on the page and open the **Style** tab. It has simple choices, such as sizes from S to XXL, your site's colors, and how much room there is around it.

**Background style** puts a fade, a glow, dots or a picture behind a section or a box. To give the whole site one, select **Whole site** on the **Layers** tab first.

At the top, choose what your changes apply to:

- **Only this one** changes what you've selected.
- **All like it** changes everything on your site with the same name, such as every `button`.

With **Tablet** or **Phone** chosen in the top bar, your changes only apply to screens of that size and smaller.

**Exact settings** has every size in pixels, and more. For anything it can't do, write your own CSS in **Site settings**. That's kept in its own file, and wins over the tab.

### Your own code

- **Anything on the page:** select it, then choose **Edit the HTML** on the **Options** tab. With nothing selected, it's the whole page.
- **On one page:** add a **Custom code** block and double-click it.
- **On every page:** use **Code for every page** in **Site settings**.

Code never runs in the editor, so a script can't break it or touch your files. It runs in the preview and on your website. In the preview it's closed off, so things that need cookies or storage only work once the site is exported or published.

## Your site's folder

Each site is a folder in `sites`. The one you had before version 0.11 stays in `site`.

| File | What it is |
| --- | --- |
| `site.json` | The site's name, tab icon, colors, language and list of pages |
| `pages/` | One HTML file for each page, with only that page's own content |
| `blocks/header.html`, `blocks/footer.html` | What all pages share |
| `styles.css` | The styles from the **Style** tab |
| `custom.css`, `head.html` | Your own CSS, and the code for every page |
| `assets/` | Images and other files |
| `saved/` | Sections you saved to use again |
| `export/` | The finished site, after you export it |

You can edit any of these by hand. If a page is open in the editor at the same time, load it again to see your change. The editor rewrites `styles.css` and drops comments from it, so keep hand-written CSS in `custom.css`.

To keep your site in Git, run `git init` in this folder. `export/` and OSSite's own notes in `.ossite/` are left out for you.

To use a site someone shared, clone it into `sites`. It's in the list right away. Only publish it after you've looked through it, since its scripts run for your visitors.

## Export it

Select **Export files**. The finished site goes in the folder `export`, inside your site's folder. Copy what's in it to any web host.

## Publish to Cloudflare Pages

You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up). The first time, select **Publish** and follow the two steps:

1. Select **Open Cloudflare**. It opens a form for a new token, with the one permission it needs filled in: **Account**, **Cloudflare Pages**, **Edit**. Select **Continue to summary**, then **Create Token**.
2. Copy the token and paste it in OSSite.

Then choose an address and select **Publish**. OSSite makes the project for you. If your account already has a project with that name, it asks before it replaces that website.

**Go back to an earlier version, or take it offline**, under **Publish**, lists what was on your website before. **Look at it** opens a version, and **Go back to it** puts it on your website right away. Your pages in the editor stay the way they are, so the next time you publish, those go up again.

**Take it offline** replaces the website with a page that says it's offline. Nothing is deleted, and your domain stays connected. To put it back, publish again or go back to an earlier version. Every version also has a long address of its own that keeps working, so delete the project in the Cloudflare dashboard if it all has to be gone for good.

To use your own domain, open the project in the Cloudflare dashboard and go to **Custom domains**.

The token is kept in the folder `data`, next to OSSite and not in your site, and never goes back to the browser. **Disconnect**, under **Publish**, makes OSSite forget it. Your website stays online. You can also put `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in `.env`, which wins.

## Open it from another machine

On a server, the [installer](#on-a-server) does this for you.

Only the machine that runs OSSite can open it, unless people have to sign in. Put a password in `.env`:

```sh
OSSITE_PASSWORD=at-least-12-characters
```

Then add one more line:

| You run it | Line to add |
| --- | --- |
| On your computer | `OSSITE_BIND=0.0.0.0` |
| With Docker | `OSSITE_LISTEN=0.0.0.0` |

Start OSSite again, and open the machine's address with `:4400` after it, such as `http://192.168.1.20:4400`.

Without HTTPS, the password isn't encrypted on its way, so only do this on a network you trust. To reach it from outside, use something with HTTPS, such as a Cloudflare Tunnel.

## Sign-in

Your account is at the bottom left. Select it, then **Sign-in settings**. Each way to sign in has its own switch, and you can use several at once. OSSite won't let you switch off the one you're signed in with until you've signed in another way, so you can't lock yourself out.

### People

Select your account, then **People**. Add someone's email address, and send them the link you get. They choose a password there, or continue with Google or Discord if you've set those up. OSSite doesn't send emails, so that part is yours.

- A link works once, for a week. For a new one, or when someone forgot their password, select **Invite link** or **Reset password** next to their name.
- **Edit sites** lets someone change and publish all sites. **Manage everything** also lets them add people, change how people sign in, and connect Cloudflare.
- **Remove** signs them out right away.

The main password is the one from `.env` or **Sign-in settings**. It works without an email address and can do everything, so keep it to yourself.

Everyone that Cloudflare Access lets in can manage everything, unless they're on this list. Then what you chose here counts. If your address is behind Access, people you invite have to be in your policy there as well.

### Cloudflare

For an address that's behind [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/).

1. Add an Access application for the address, with a policy for who may come in.
2. Open OSSite at that address, and sign in with your password once more.
3. In **Sign-in settings**, OSSite says that it found Cloudflare Access. Select **Use it**.
4. Switch **Password** off if you don't want it any more, and save.

OSSite checks Cloudflare's signature on every request, so someone on your network who goes around Cloudflare still can't get in.

### Google

1. Open OSSite at an address that starts with `https://`. Google doesn't accept others.
2. In [Google Cloud](https://console.cloud.google.com/apis/credentials), create an OAuth client ID of the type **Web application**. Add the redirect URI that **Sign-in settings** shows.
3. Copy the client ID and client secret to OSSite. Only the [people](#people) you've added can sign in.

### Discord

1. In the [Discord developer portal](https://discord.com/developers/applications), create an application. Under **OAuth2**, add the redirect that **Sign-in settings** shows.
2. Copy the client ID and client secret to OSSite. Only the [people](#people) you've added can sign in. Use the address of their Discord account, which has to be verified.

### No sign-in

**Nobody has to sign in** switches it all off. Anyone who can open the address can then change your sites and publish them, so only use it where something else keeps people out.

### Locked out

Delete `data/sign-in.json` and start OSSite again. The password in `.env` works again then. That also empties the list of people.

## Update OSSite

When there's a new version, the sidebar says so. Select it to see what's new and the command to run. To look right away, select your account at the bottom left, then **Check for updates**.

OSSite asks GitHub for [the list of versions](CHANGELOG.md) once a day at most, while the editor is open. It sends nothing about you or your sites, though GitHub sees the internet address it comes from, as with any website. Turn off **Check once a day** in the same place if you don't want that. It never updates by itself.

```sh
git pull
npm start
```

With Docker, run `git pull`, `mkdir -p sites`, then `docker compose up -d --build`. On a server, run `git pull`, then `bash install/docker.sh`. Your sites aren't changed.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| `npm: command not found` | Node.js isn't installed. Get it from [nodejs.org](https://nodejs.org), or use [Docker](#on-a-server). |
| You can't sign in any more | See [Locked out](#locked-out). |
| Google says `redirect_uri_mismatch` | The redirect URI at Google has to be exactly the one in **Sign-in settings**. |
| "Port 4400 is in use" | Close the other program, or put `OSSITE_PORT=4401` in `.env` and open that port instead. |
| `bad option: --env-file-if-exists` | Your Node.js is too old. Install 22.9 or newer. |
| "has files in it, but no site.json" | OSSite only opens an empty folder or one it made. Choose another folder. |
| "OSSite doesn't answer to this address" | This is only checked when nobody has to sign in. Put the address you typed in `OSSITE_HOSTS` in `.env`, without the port. |
| "OSSite can't write to the folder" | See the row about Docker and `permission denied`. |
| "This page was changed somewhere else" | It's open in two tabs, or its files were changed by hand. Select **Load it again**. |
| "Cloudflare refused the token" | Under **Publish**, select **Disconnect** and connect it again. |
| "is built from a Git repository" | Cloudflare doesn't take files for a project like that. Choose another project name. |
| Docker says `permission denied` | The container can't write to `site`, `sites` or `data`. On a server, run `bash install/docker.sh`. Otherwise run `id -u` and `id -g`, and put `OSSITE_USER=1001:1001` in `.env` with your own numbers. |
| A custom font or script doesn't show in the editor | Scripts only run in the preview. Load fonts from `custom.css`. |

## Work on it locally

```sh
npm test
```

For a new version, change the number in `package.json` and add it to the top of `CHANGELOG.md`. Everyone who runs OSSite is told about it once that's on GitHub. In a fork, change `repository` in `package.json` as well, so that it looks for your versions.

There are no packages to install. OSSite is plain JavaScript on Node.js, and [GrapesJS](https://grapesjs.com) 0.23.9 is included in `vendor/grapesjs`. Two of its defaults are turned off in `src/editor/editor.js`: it reports usage to its makers, and it loads icons from the web.

| File | What it does |
| --- | --- |
| `src/index.js` | Reads the settings and starts the server |
| `src/server.js` | Serves the editor, and keeps other websites out |
| `src/sites.js` | The list of sites, deleted ones, and brands |
| `src/store.js` | Reads and writes one site's folder |
| `src/links.js` | Finds and renames links between pages |
| `src/build.js` | Puts the finished site together |
| `src/dark.js` | Makes the other theme from a site's own colors |
| `src/menu.js`, `src/theme.js` | Run on the finished site, for its menu and its theme button |
| `src/publish.js` | Sends it to Cloudflare Pages |
| `src/connection.js` | Connects your Cloudflare account |
| `src/updates.js` | Looks for a new version |
| `src/auth.js`, `src/sign-in.js` | Who may open the editor, the list of people, and the pages where they sign in |
| `src/editor/` | The list of sites (`home.js`) and the editor (`editor.js`) in the browser. Add your own blocks in `blocks.js`, and ready-made sections in `sections.js` and `sections.css`, and the simple choices on the Style tab in `quick.js`. |
| `starter/` | What a new site begins with |

## Limits

- One person at a time. A second tab can't overwrite the first, but it has to load the page again.
- All addresses are one level deep, such as `example.com/prices` but not `example.com/shop/prices`. Folders only sort your pages.
- Files can be up to 25 MB each, which is the most that Cloudflare Pages takes.
- There's no form block, since a form needs a server to receive it. You can paste one from a form service into a **Custom code** block.

## License

OSSite is open source under the [GNU Affero General Public License, version 3](LICENSE).

- **You can** use it, change it and share it for free.
- **If you change it and other people use your version,** even only over the internet, you have to offer them the source code of that version under the same license.
- **The sites you make are yours.** This license doesn't cover them.

This is a summary. The license itself is what counts.

GrapesJS is under the [BSD 3-Clause License](vendor/grapesjs/LICENSE). The font is Hanken Grotesk, under the [SIL Open Font License](src/fonts/OFL.txt). You can change the OSSite name and logo in your own version. See [BRAND.md](BRAND.md). The logos of Cloudflare, Google and Discord belong to them, and OSSite isn't affiliated with or endorsed by them.
