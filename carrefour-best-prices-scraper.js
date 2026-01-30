const { Builder, By, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const fs = require('fs');
const fastcsv = require('fast-csv');

/**
 * This script crawls the Spanish Carrefour online supermarket for a set
 * of grocery terms and writes a normalized price list to a CSV.  It was
 * modelled on the Eroski scraper supplied by the user but adapted
 * specifically for the Carrefour site.  It performs the following high level steps:
 *
 *   1. Launch a Chrome browser via selenium‑webdriver with images disabled
 *      to minimise bandwidth usage.
 *   2. For each search term in the shopping list a request is made to
 *      Carrefour’s search page via the query parameter ("?q=<term>").
 *   3. After the page loads the script attempts to dismiss cookie and
 *      promotional pop‑ups so subsequent navigation isn’t blocked.
 *   4. The page is scrolled to the bottom to ensure all products are
 *      lazily loaded.
 *   5. Each product card on the results page is parsed to extract its
 *      name, current price, weight and unit.  The script infers the
 *      weight from the product’s alt text (e.g. “Nueces peladas 400 g.”)
 *      and converts common units such as kilograms or litres to grams or
 *      millilitres.  Where possible, offers such as “2x1” or “3x2” are
 *      detected from the card’s text.  The standardised price is then
 *      calculated as price per base unit (e.g. €/kg or €/l).  Each
 *      record is written to a CSV with the shopping list category and
 *      current date.
 *
 * Note:  Carrefour’s frontend is highly dynamic and its class names may
 * change over time.  This scraper uses broad CSS selectors and
 * defensive try/catch blocks to remain resilient to minor changes.
 */

async function scrapeCarrefour() {
  // Configure Chrome to run without loading images to speed up scraping
  const options = new chrome.Options();
  options.addArguments('--disable-search-engine-choice-screen');
  // block image requests
  options.setUserPreferences({
    profile: {
      default_content_settings: { images: 2 },
      managed_default_content_settings: { images: 2 },
    },
  });

  const driver = await new Builder().forBrowser('chrome').setChromeOptions(options).build();
  // Open a CSV stream for output
  const csvStream = fastcsv.format({ headers: true });
  const csvFile = fs.createWriteStream('carrefour.csv', { flags: 'a' });
  csvStream.pipe(csvFile).on('end', () => process.exit());

  // Build shopping list.  Each key is a category and each value
  // contains one or more query strings to search for on Carrefour.
  const shoppingList = {
    'café soluble': ['café soluble nescafé', 'café soluble marcilla', 'café soluble'],
    'avena integral': ['avena integral'],
    'bebida vegetal': [
      'leche de avena fortificada',
      'leche de soja fortificada',
    ],
    'fruta fresca': ['fruta fresca', 'plátanos', 'bananas', 'melocotón', 'pera'],
    'frutos secos': ['frutos secos', 'nueces', 'almendras'],
    'arroz integral': ['arroz integral'],
    'garbanzos/lentejas/alubias cocidos': [
      'garbanzo cocido',
      'lenteja cocida',
      'alubia cocida',
    ],
    'brócoli': ['brócoli'],
    'tomate': ['tomate'],
    'aceite de oliva': ['aceite de oliva'],
    'harina de garbanzo': ['harina de garbanzo'],
    'lechuga': ['lechuga'],
    'tomate cherry': ['tomate cherry'],
    'espinacas frescas': ['espinacas frescas'],
    'pimiento rojo': ['pimiento rojo'],
    'tofu': ['tofu'],
    'pan integral': ['pan integral'],
    'spaghetti/arroz integral': ['spaghetti integral', 'arroz integral'],
    'salsa de tomate sin azúcar': ['salsa de tomate sin azucar'],
    'quinoa': ['quinoa'],
    'pepino': ['pepino'],
    'calabacín': ['calabacin'],
    'yogurt de soja sin azúcar': ['yogur soja sin azucar', 'yogur soja natural'],
    'puerro': ['puerro'],
    'apio': ['apio'],
    'aguacate': ['aguacate'],
    'cebolla roja/morada': ['cebolla roja', 'cebolla morada'],
    'champiñones': ['champiñones', 'champiñon', 'champinones'],
    'patata': ['patata'],
    'aceite de coco': ['aceite de coco'],
    'guisantes y maíz lata': ['guisantes lata', 'maiz lata'],
    'salsa de soja light': ['salsa de soja light', 'salsa de soja baja sal'],
    'soja texturizada': ['soja texturizada'],
    'gel lavavajillas somat': ['gel lavavajillas somat', 'somat gel lavavajillas'],
  };

  // Determine current date for record keeping
  const today = new Date();
  const dateString = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;

  // Helper function to dismiss cookies/pop‑ups once per session
  let popupsHandled = false;
  async function handlePopups() {
    if (popupsHandled) return;
    // Attempt to click "Rechazar todas" (reject all cookies)
    try {
      const rejectBtn = await driver.findElement(By.xpath("//button[contains(text(),'Rechazar') or contains(text(),'Rechazar todas')]"));
      await rejectBtn.click();
    } catch (_) {}
    // Close "Mis productos" overlay if present
    try {
      const closeBtn = await driver.findElement(By.css("div[role='dialog'] button[aria-label='Cerrar'], div[role='dialog'] button span:contains('Cerrar')"));
      await closeBtn.click();
    } catch (_) {}
    popupsHandled = true;
  }

  // Iterate through shopping list categories
  for (const [category, queries] of Object.entries(shoppingList)) {
    for (const query of queries) {
      // Build search URL.  Using encodeURIComponent ensures spaces and
      // accented characters are correctly transmitted.
      const url = `https://www.carrefour.es/supermercado/?q=${encodeURIComponent(query)}`;
      await driver.get(url);
      // Give the page a moment to begin loading
      await driver.sleep(2000);
      await handlePopups();
      // Wait until at least one product card is present on the page
      await driver.wait(until.elementsLocated(By.css('div.product-card, div.product-card__parent')), 15000).catch(() => {});
      // Scroll down to load all products (the site lazy loads as you scroll)
      let lastHeight = await driver.executeScript('return document.body.scrollHeight');
      while (true) {
        await driver.executeScript('window.scrollTo(0, document.body.scrollHeight)');
        await driver.sleep(2000);
        const newHeight = await driver.executeScript('return document.body.scrollHeight');
        if (newHeight === lastHeight) break;
        lastHeight = newHeight;
      }
      // Retrieve product cards.  Carrefour wraps each card in a parent
      // element with an attribute "app_price" containing the current price.
      const productCards = await driver.findElements(By.css('div.product-card__parent, div.product-card'));
      for (const card of productCards) {
        try {
          // Extract product name from image alt attribute or fallback to
          // anchor title.  The alt text usually contains the full name
          // including weight (e.g. "Café soluble natural Nescafé 300 g.").
          let name = '';
          try {
            const img = await card.findElement(By.css('img'));
            name = await img.getAttribute('alt');
          } catch (_) {
            // fallback: grab any visible text from the card
            name = await card.getText();
          }
          name = (name || '').trim().toLowerCase();
          if (!name) continue;
          // Extract price.  Try the custom attribute first then look for
          // numeric values in the text.  Replace comma with dot to
          // standardise decimal separator.
          let priceStr = '';
          try {
            priceStr = await card.getAttribute('app_price');
          } catch (_) {}
          if (!priceStr) {
            // Search for a price pattern in the card’s text, e.g. "10,69 €"
            const text = await card.getText();
            const match = text.match(/(\d+[,.]\d+)\s*€?/);
            priceStr = match ? match[1] : '';
          }
          if (!priceStr) continue;
          const price = parseFloat(priceStr.replace(',', '.'));
          // Parse weight and unit from the name.  Accept patterns like
          // "300 g", "1 kg", "750 ml", "2 x 200 g" etc.
          let weight = null;
          let unit = '';
          const weightMatch = name.match(/(\d+[,.]?\d*)\s*(kg|g|ml|l|cl|ud|unidad|unidades)/);
          if (weightMatch) {
            weight = parseFloat(weightMatch[1].replace(',', '.'));
            unit = weightMatch[2].toLowerCase();
          }
          // Handle multipack expressions like "2 x 200 g" or "3x200g"
          const multiMatch = name.match(/(\d+)\s*[xX]\s*(\d+[,.]?\d*)\s*(kg|g|ml|l|cl)/);
          if (multiMatch) {
            const count = parseFloat(multiMatch[1]);
            const perPack = parseFloat(multiMatch[2].replace(',', '.'));
            unit = multiMatch[3].toLowerCase();
            weight = count * perPack;
          }
          // Convert units to base grams or millilitres for comparability
          let baseWeight = weight;
          let baseUnit = '';
          if (unit.includes('kg')) {
            baseWeight = weight * 1000;
            baseUnit = 'g';
          } else if (unit === 'l') {
            baseWeight = weight * 1000;
            baseUnit = 'ml';
          } else if (unit === 'cl') {
            baseWeight = weight * 10;
            baseUnit = 'ml';
          } else if (unit.includes('ml')) {
            baseWeight = weight;
            baseUnit = 'ml';
          } else if (unit === 'ud' || unit === 'unidad' || unit === 'unidades') {
            baseWeight = weight || 1;
            baseUnit = 'ud';
          } else {
            baseUnit = unit || 'g';
          }
          // Compute offer type by scanning for common promotion strings
          let offerType = '';
          let offer = 0;
          try {
            const cardText = await card.getText().toLowerCase();
            if (cardText.includes('3x2')) {
              offerType = '3x2';
              offer = 1;
            } else if (cardText.includes('2x1')) {
              offerType = '2x1';
              offer = 1;
            } else if (cardText.includes('2ª unidad') || cardText.includes('segunda unidad')) {
              offerType = 'segunda unidad';
              offer = 1;
            }
          } catch (_) {}
          // Calculate standard price per base unit if weight is available
          let standardPriceCalculate = '';
          if (baseWeight) {
            standardPriceCalculate = ((price / baseWeight) * (baseUnit === 'ud' ? 1 : 1000));
            standardPriceCalculate = Math.round(standardPriceCalculate * 100) / 100;
          }
          csvStream.write({
            market: 'Carrefour',
            category,
            name,
            weight: baseWeight || '',
            weight_format: baseUnit || '',
            price,
            offer,
            offer_type: offerType,
            standard_price_calculate: standardPriceCalculate || '',
            date: dateString,
            query,
          });
        } catch (err) {
          // ignore errors for individual cards to allow scraping to continue
          continue;
        }
      }
    }
  }
  // Close streams and browser
  csvStream.end();
  await driver.quit();
}

scrapeCarrefour().catch((err) => {
  console.error(err);
});