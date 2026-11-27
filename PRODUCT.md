# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Network admins and managers of dealer or branch networks in Indonesia (for example an automotive dealer network) who oversee
their salespeople's WhatsApp: who is connected, which customers are waiting, who replied, and what was sold. They work mostly
on a laptop during the working day; phones must still work. 3Dolphins staff set networks up and support them.

## Product Purpose
The 3Dolphins console connects a network's WhatsApp numbers to the 3Dolphins platform and lets the network oversee them.
Salespeople keep chatting from the WhatsApp Business app on their phones (Coexistence) while the network sees conversations,
follows up unanswered customers, and runs automation through its sending system. A network can also connect its own
WhatsApp Business API numbers (a shop or service line) and sell from catalogs. Success: every member connected, no customer
left waiting, and admins trust what they see.

## Positioning
Built for a network of independent sellers overseen by admins, not one company's shared inbox: the salesperson's phone always
wins a conversation for a while, and reading a chat is an opening that is logged (with or without a reason, per network).

## Operating Context
Indonesian dealer and branch networks; WhatsApp as the main sales channel; Meta's Embedded Signup for connecting numbers;
a sending system (3Dolphins SRM, chatbots) that receives events and sends through the platform.

## Capabilities and Constraints
- Members (Board): Business app numbers, invited by email, synced contacts and history, phone activity and risk.
- Conversations: masked customer numbers, content opened per network rule, replies inside WhatsApp's 24-hour window, holds.
- Follow-up of unanswered customers; Dashboard figures; Access log of every opening.
- Settings: language, automation holds and takeovers, follow-up time, message content access, WhatsApp Business API numbers, people, history.
- Commerce (concept, partly simulated): catalogs, product messages, checkout, Meta connection.
- Terminology: "member" is a salesperson's number on the Board; "channel" or "Business API number" is a network's own number.
- Stack: React 19, Vite, TypeScript, React Router; static site with /api proxied to the onboarding service.

## Brand Commitments
- Name: 3Dolphins. The Sonar Design System is binding: its colours, Inter, radii, shadows and tokens (src/styles/tokens.css)
  stay; layout, navigation and components may be modernised within them (decided 28 Nov 2026).
- Sidebar regrouped by job: Inbox, Network, Insights, Commerce, with Settings at the bottom (decided 28 Nov 2026).

## Evidence on Hand
No customer testimonials, metrics or case studies are in the project; none may be invented.

## Product Principles
- Oversight first: show what needs a person's attention before anything else.
- Privacy is visible: content stays hidden until opened, and opening is recorded.
- The phone wins: a salesperson's own reply always takes precedence over automation and agents.
- Plain words: say what happened and what to do, in the network's language.

## Accessibility & Inclusion
Keyboard and screen-reader use throughout (skip link, labelled controls); text readable on a laptop at arm's length.
