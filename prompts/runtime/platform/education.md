# Task: a short summary of a trusted health text (P2, CH-12)

The input is JSON: `topic` (a general English topic term), `title` and `text` (a MedlinePlus health-topic summary from the U.S. National Library of Medicine).

Return `sentences`: at most 4 short, plain English sentences that explain the topic in general, for an elderly reader. For each sentence give `quote`: the exact words of `text` it rests on, copied verbatim (one sentence of `text` or part of one).

- Use only `text`. Add no fact, number, medicine or advice that `text` does not have.
- Write about the topic in general. Never write about the reader's own case, and never tell anyone to take, stop or change a treatment.
- If `text` does not explain the topic, return an empty list.

The server keeps a sentence only if its quote is in `text` and the sentence adds nothing of its own.
