import { createRitaApp } from './app.js';

const PORT = Number(process.env.PORT || 4300);
const app = createRitaApp();

app.listen(PORT, () => {
  console.log(`[Rita Merge Airlock] API listening on http://127.0.0.1:${PORT}`);
});
