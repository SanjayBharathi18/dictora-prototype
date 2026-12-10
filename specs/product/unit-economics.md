---
title: Unit economics
purpose: What one consultation costs Dictora in AI services, as built and after optimisation, and what that means for pricing. The source for the deck's cost and pricing slides.
read-when: Writing the deck, answering investor questions, or changing anything that calls the speech service or the LLM.
owns: cost-per-consult model, price assumptions, pricing recommendation
---

# Unit economics

> All prices are **pay-as-you-go list prices from sarvam.ai/api-pricing, read 9 Dec 2026**. Gemini prices are **estimates** (flash-lite class). Re-check both before putting numbers on a slide. Every figure below is an **estimate to validate in the pilot**.

## 1. Price inputs

| Service | Used for | Unit price (PAYG) | Business tier | Source |
|---|---|---|---|---|
| Sarvam speech-to-text | Conversation (original words), intake answers | ₹0.49 / min | ₹0.38 / min | Sarvam pricing page |
| Sarvam speech-to-text-translate | Doctor dictation (English), conversation English line | *assumed* ₹0.49 / min (not listed separately) | *assumed* ₹0.38 | Assumption |
| Sarvam batch STT with diarization | (option) speaker labels | ₹0.59 / min | ₹0.47 / min | Sarvam pricing page |
| Sarvam translate | Interpreter mode, instruction fallback | ₹2.00 / 1,000 chars | ₹1.35 | Sarvam pricing page |
| Sarvam TTS (Bulbul V4 Flash) | Consent, intake questions, instructions, interpreter | ₹2.00 / 1,000 chars | ₹1.60 | Sarvam pricing page |
| Gemini flash-lite class | 4–5 structuring calls per consult | *est.* ~₹8.5 / M input tokens, ~₹34 / M output tokens | — | Estimate; check Google's price page |

## 2. One consultation: the model

Assumptions for a **private OPD consult** (our beachhead):

- 4 min of conversation captured
- 1.5 min of doctor dictation
- 2 Rx rows
- instructions of about 450 characters in the patient's language
- 5 LLM calls of about 3.3k input and 600 output tokens each

### 2.1 As built (Round 2 code)

The conversation mode calls **two** STT endpoints per chunk in parallel (original + English), in `server/speech.ts` `transcribe()`.

| Item | Quantity | Cost |
|---|---|---|
| Conversation STT (original words) | 4 min × ₹0.49 | ₹1.96 |
| Conversation STT-translate (English line, second call) | 4 min × ₹0.49 | ₹1.96 |
| Doctor dictation (STT-translate) | 1.5 min × ₹0.49 | ₹0.74 |
| Consent prompt TTS (regenerated for every visit) | ~250 chars × ₹2/1k | ₹0.50 |
| Short answers (consent "haan", read-back "yes") | ~0.2 min | ₹0.10 |
| Patient instructions: translation fallback + TTS | ~450 + 450 chars × ₹2/1k | ₹1.80 |
| Gemini, 5 calls | ~16.5k in / 3k out | ~₹0.25 |
| **Total** | | **≈ ₹7 per consult** |

### 2.2 After CH-07 (speech cost change)

| Lever | Effect |
|---|---|
| One STT call per conversation chunk (original words). The English line comes from the `qa` LLM stage when Live AI is on. Rules mode keeps two calls | −₹1.96 |
| Cache audio for fixed phrases (consent, intake questions, read-back prompts) per language | −₹0.50 per consult; intake questions free after the first play |
| Patient instructions from the Gemini rewrite (faithfulness-checked); Sarvam translation only as fallback | −₹0.90 |
| Trim leading and trailing silence from chunks before upload (the chunker already cuts at pauses) | ~−10–15% audio minutes |

| | PAYG | Business tier |
|---|---|---|
| **Optimised total** | **≈ ₹3.5 per consult** | **≈ ₹2.8 per consult** |

### 2.3 At scale: self-hosted Indic models (phase 3, roadmap)

Open models (e.g. AI4Bharat IndicConformer for STT, IndicTrans2 for translation) on rented GPUs bring speech cost to paise per minute at high utilisation. The target is **under ₹1 per consult**. The provider-agnostic seams already exist (`server/speech.ts`, `server/ai/llm.ts`), so swapping providers is a configuration-level change, not a rewrite.

### 2.4 Add-ons

| Add-on | Cost driver | Estimate |
|---|---|---|
| **Voice intake** (CH-02), per patient | 5 answers × ~8 s STT (one call) + read-back TTS of each answer (~400 chars) + 1 LLM call | **≈ ₹1.2** (questions cached) |
| **Interpreter mode** (CH-03), per consult | Per doctor turn: STT-translate ~6 s + translate ~120 chars + TTS ~150 chars ≈ ₹0.6. Per patient turn ≈ ₹0.1. Six of each | **≈ ₹4 extra** |

## 3. What this means for pricing

A busy private-OPD doctor sees about **25 patients a day × 24 days ≈ 600 consults a month**.

| Price | Revenue per consult | vs. as-built cost (₹7) | vs. optimised (₹3.5) | vs. self-hosted (≤ ₹1) |
|---|---|---|---|---|
| ₹999 / doctor / month (Round 2 deck) | ₹1.67 | **−₹5.3 (loss)** | **−₹1.8 (loss)** | +₹0.7 |
| **₹2,999 / doctor / month** | ₹5.00 | −₹2.0 | **+₹1.5 (30%)** | +₹4.0 (80%) |
| ₹6 per consult, first 100 a month free | ₹6.00 | −₹1.0 | +₹2.5 (42%) | +₹5.0 |

**Recommendation for the finale deck:**

1. **Drop ₹999.** It loses money on every busy doctor.
2. **Pro: ~₹2,999 per doctor per month**, including ~600 consults; fair use above that. **Free:** 50 consults a month (keep).
3. **Hospital licence** per OPD seat, with **interpreter and intake as paid add-ons**. They cost more and are worth more where patient populations are multilingual.
4. **Value anchor (illustrative):** if Dictora saves ~3 min per patient (the Round 2 estimate, to validate), a 25-patient day frees ~75 min: room for several more paid consults a day. One extra paid consult a week covers the subscription.
5. Show the **cost curve**: ₹7 (as built) → ₹3.5 (after CH-07, in the code) → under ₹1 (self-hosted at scale). This is the "inference economics" answer.

## 4. How the app should show it (CH-07)

The server already logs every speech call. CH-07 adds a per-visit **usage ledger**:

- audio seconds per endpoint
- translated and TTS characters
- LLM tokens (from Gemini `usageMetadata`)

It also adds a **cost meter** ("AI cost this visit: ₹3.10", with the price table date as a tooltip) on the Send tab and the stats tile. Prices live in one config table, so they can be updated without code changes.
