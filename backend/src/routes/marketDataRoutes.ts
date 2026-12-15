import { Router } from "express";
import {
  getBankRateHistory, getExchangeRateHistory, getExchangeRates, getInflationHistory, getOfzHistory, getOfzYields,
} from "../services/marketHistory.js";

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
    res.json(await getInflationHistory());
  } catch {
    res.status(503).json({ error: "Could not load Bank of Russia inflation data." });
  }
});

marketDataRoutes.get("/bank-rate", async (_req, res) => {
  try {
    res.json(await getBankRateHistory());
  } catch {
    res.status(503).json({ error: "Could not load Bank of Russia interest rates." });
  }
});

marketDataRoutes.get("/ofz-yields", async (_req, res) => {
  try {
    res.json(await getOfzYields());
  } catch {
    res.status(503).json({ error: "Could not load Russian government bond yields." });
  }
});

marketDataRoutes.get("/ofz-yields/history", async (_req, res) => {
  try {
    res.json(await getOfzHistory());
  } catch {
    res.status(503).json({ error: "Could not load Russian government bond yield history." });
  }
});

marketDataRoutes.get("/exchange-rates/history", async (_req, res) => {
  try {
    res.json(await getExchangeRateHistory());
  } catch {
    res.status(503).json({ error: "Could not load Bank of Russia exchange rate history." });
  }
});
