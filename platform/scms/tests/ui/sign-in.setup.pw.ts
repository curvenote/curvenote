import { test as setup } from './fixtures';
import { PERSONAS, signIn, storageState, type Persona } from './personas.js';

for (const persona of Object.keys(PERSONAS) as Persona[]) {
  setup(`sign in as ${persona}`, async ({ page }) => {
    // The first visit to a cold dev server compiles the login page and the app.
    setup.setTimeout(120_000);
    await signIn(page, persona);
    await page.context().storageState({ path: storageState(persona) });
  });
}
