# Claiming and Unclaiming Issues

Welcome to OpenTrail! To give every contributor a fair chance to participate and keep tasks moving forward, we use an automated bot workflow to manage issue assignments. This guide walks you through finding available issues, claiming them, and releasing them if your schedule changes.

## Quick Reference

| Action / Policy | Command or Rule |
| ----- | ----- |
| **Claim an issue** | Comment `/claim` on an open, `available` issue |
| **Release an issue** | Comment `/unclaim` on an issue assigned to you |
| **Active claim limit** | Maximum of **2** active issues per contributor |
| **Stale reminder** | Triggered after **3 days** of inactivity (`stale` label added) |
| **Auto-unassign** | Triggered after **5 days** of inactivity with no linked open PR (`available` label restored) |

## 1. Finding an Issue to Work On

Before claiming a task, make sure it is open for assignment and matches your contributor tier.

1. Go to the repository's **Issues** tab.

2. Filter the issue list by combining the `available` label with your contributor tier label:

   ```
   is:issue is:open label:available label:"<your-tier-label>"
   ```

   *(Check [CONTRIBUTING.md](../CONTRIBUTING.md) for the exact tier label names used in this repository.)*

3. Read the issue description, acceptance criteria, and any existing comments to ensure you understand the scope before claiming.

## 2. Claiming an Issue

Once you find a task you are ready to work on:

1. Leave a comment on the issue containing only the `/claim` command:

   ```
   /claim
   ```

2. The OpenTrail bot will check your eligibility and automatically assign the issue to you.

> [!NOTE]
> **Active Claim Limit:** To keep issues accessible to the whole community, you may have a **maximum of 2 active claims** at a time. If you already have 2 assigned issues, the bot will decline new `/claim` requests until you either merge a pull request that closes an existing task or release one with `/unclaim`.

## 3. Unclaiming an Issue

Life gets busy, and priorities shift—that is completely okay! If you realize you can no longer finish a task you claimed, please release it as soon as possible so another contributor can pick it up.

Leave a comment on the issue with:

```
/unclaim
```

> [!TIP]
> If you have already started investigating or hit a blocker, leaving a short note about what you tried is hugely appreciated and helps the next contributor get a head start.

## 4. Inactivity & Auto-Unassign Policy

To prevent tasks from stalling indefinitely, our bot monitors activity on all claimed issues:

* **3-Day Stale Reminder:** If there is no activity (comments, linked commits, or a draft pull request) on your claimed issue for **3 days**, the bot applies the `stale` label and pings you with a friendly check-in. If you are still working on it, simply post a brief status update or open a Draft PR.

* **5-Day Auto-Unassign:** If the issue remains inactive for **5 days** total (2 days after the stale reminder) and has **no linked open PR**, the bot automatically unassigns you and restores the `available` label so someone else can take over.

## Frequently Asked Questions

* **Why didn't the bot respond to my `/claim` comment?**
  Make sure the issue has the `available` label, matches your tier, and that you do not already have 2 active claims. Also ensure `/claim` is spelled correctly on its own line.

* **How do I prevent my issue from going stale if it's taking a few days?**
  Post a quick progress update in the issue comments or open a **Draft Pull Request** linked to the issue. Both reset the inactivity timer.

* **Can I re-claim an issue after being auto-unassigned?**
  Yes, as long as the issue still has the `available` label and hasn't been claimed by someone else.

## Before You Open a Pull Request

Make sure your changes align with the workflow rules in [CONTRIBUTING.md](../CONTRIBUTING.md) and that all local checks pass before submitting:

```
npm run check
```
