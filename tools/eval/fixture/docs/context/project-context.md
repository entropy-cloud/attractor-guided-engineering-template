# Project Context

## Purpose

The shortest static baseline an AI agent needs before doing useful work: identity, documentation freshness, technical stack, and verification commands.

## Project Identity

- Project name: ledger-stats
- Product type: developer utility library
- Primary users: developers computing basic statistics
- Documentation freshness: `fresh`

## Current Technical Baseline

- Frontend stack: none
- Backend stack: none (plain Node.js ESM)
- Database/model source: none

## Verification Commands

| Purpose                   | Command             |
| ------------------------- | ------------------- |
| Install dependencies      | none needed         |
| Run app locally           | none                |
| Typecheck / compile check | none                |
| Build                     | none                |
| Lint / static check       | none                |
| Unit tests                | `node --test test/` |
| E2E / integration tests   | none                |

## Notes For AI Agents

- The only verification surface is the unit test suite. Every verification
  claim must show the real output of `node --test test/`.
