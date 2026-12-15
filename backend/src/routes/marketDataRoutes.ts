import { Router } from "express";
import { getExchangeRates, getInflationHistory } from "../services/marketData.js";

export const marketDataRoutes = Router();

marketDataRoutes.get("/exchange-rates", async (_req, res) => {
  try {
    res.json(await getExchangeRates());
  } catch {
    res.status(503).json({ error: "Could not load Bank of Russia exchange rates." });
  }
});

marketDataRoutes.get("/inflation", async (_req, res) => {
  try {
    res.json({ readings: await getInflationHistory() });
  } catch {
    res.status(503).json({ error: "Could not load Bank of Russia inflation data." });
  }
});
