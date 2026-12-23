# Saved LLM answers (cassettes)

Each file is one recorded LLM answer, named by a hash of the request (prompt, output format and generation settings). Tests and CI run with `LLM_MODE=replay` and read answers from here, so they never call a provider.

- The answers for `test/judge-replay.test.ts` are recorded with `LLM_MODE=record pnpm --filter @groundwork/api record:judge`.
- To add other answers: run the code once with `LLM_MODE=record` and a working provider. Missing answers are fetched and saved; existing ones are reused.
- Only fictional data goes in prompts, so these files are safe to commit.
- A changed prompt means a new hash: re-record, and delete cassettes nothing uses any more.

See `apps/api/src/ai/` and T-015 in the private decisions log.
