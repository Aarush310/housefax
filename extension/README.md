# HouseFax for Daft (Chrome extension)

Adds the HouseFax satellite check to Daft.ie:

- **Listing pages**: a panel under the address with the score, flood and fire history, questions to ask the agent, and links to the full report and the map.
- **Search results**: a grade badge on every home we have NISAR radar records for.

Daft already puts each listing's exact coordinates in the page, so there is no address guessing.

## Install (developer mode)
1. Start HouseFax: `./start.sh` (or use the live server, https://housefax-three.vercel.app, which is the default).
2. In Chrome open `chrome://extensions`, switch on **Developer mode** (top right).
3. Click **Load unpacked** and choose this `extension` folder.
4. Open a listing, e.g. https://www.daft.ie/property-for-sale/athlone-westmeath

To use a deployed HouseFax server, click the extension icon and change **HouseFax server**.
