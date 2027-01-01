# Gathering references

A **reference** is a website or picture a study draws on. The person approves the ones they
like in the gallery, and the first round is designed from those. The set belongs to the study,
not to a round, and can exist before any design does: ask, gather, stop, then design.

## When

- **Asked for** — *find some inspiration*, *show me sites like this*: gather, once you
  have asked what is below.
- **Offer it** for a greenfield project, or large new UI not rooted in what exists, such as a
  major new component or a new marketing page. Offer once, as a question of its own in part
  one, and take no for an answer. It is an option, never a step the work waits on.
- **Otherwise leave it out.** A pass over an existing screen has its reference already.

Settle the job first. Until you know what the screen has to do, you can only search for its
category.

## Ask where to look

**Ask before the first search, even when they asked you to gather.** They approve from what you
bring back, so a wrong guess about where to look costs them the whole set. When you are offering,
ask in the same message.

- **Where to look:** the kinds of site or trades worth searching, as a few choices drawn from the
  job, with the ones you would start from marked.
- **What they already like:** sites or products, and what they like about each.
- **What to avoid:** competitors they must not resemble, or a look they are tired of.

Skip only what the request has made obvious: *sites like Linear and Stripe* answers the second and
leaves the other two. *No preference* is an answer; go and look.

## Look wide

Their answers say where to start and what to leave out. Look wide within them.

Searching for the category returns the sites everyone has seen, and a round designed from those
looks like them. Search for **the job and what makes it hard** instead: *choosing between forty
near-identical things*, not *ecommerce*.

- Keep one or two of the category's usual examples as a baseline, no more.
- Take most from elsewhere: another trade with the same problem, a small studio, a public
  service, a museum, a publication, another country. A roundup or awards site is one taste; if
  you use one, use it for a single entry.
- Vary the answer, not the skin: dense and sparse, picture-led and text-led, one long page and
  many short ones.
- Link the page that does the thing, which is seldom the home page.
- About ten is comfortable to judge, and 25 is the most to ask of anyone. If two would get the
  same line, keep one.

Sites the person named go in too.

## Add each one with its line

```
atelier inspiration add seat-picker https://example.com/seats --line "The price stays beside the map while you choose, so nobody goes back to check it" --at "Your seats"
```

This starts the study if there is none. Several can run at once. `--image <file>` adds a picture
you already have, `--name` replaces the site's name, and `--at` opens the picture at the part the
line is about: some words on the page, or `35%` for that far down.

**A useful line names one thing visible in the picture and says why it matters to this
question.** The person approves or passes on that, so they have to be able to find it and
disagree with it. *Clean, modern layout* fits every site and tells neither of you what was
approved. No command rewrites a line; to change one, remove the reference and add it again
before anyone reacts to it.

## Check every picture before you hand over

Open each one. `add` hides consent and login dialogs without answering them, and says when there
is no picture, when the page is probably covered, and when the page is longer than the picture.
**It cannot tell you the rest:** a robot check, a page whose content never loaded, one screen of a
long page. Those look like a clean capture until you open them.

| what you see | do |
|---|---|
| covered, half loaded or not the page you meant | `atelier inspiration picture <study> <n>` takes it again |
| the same again, or the site refused | supply one you or the person can take: `atelier inspiration picture <study> <n> <file>` |
| no way to get one | leave it with its link, or remove it if the line means nothing without a picture |

Never sign in or get round a robot check to take one. A picture the person has approved or
written on is kept, so do this before they look. Clear out your own misses with
`atelier inspiration remove <study> <n>`; numbers are not reused, so a gap is fine.

## Then stop

Run `atelier dev` and link to `?p=<study>/inspiration`. Ask them to approve what they like, pin a
note where something is worth saying, and add pictures of their own. They need not answer every
one. **Propose no directions until they reply.**

What they say in chat is recorded for them:

```
atelier inspiration approve seat-picker 2 5            they said they like 2 and 5
atelier inspiration approve seat-picker 5 --undo       they took 5 back
atelier note seat-picker/inspiration/3 "too dense, but the legend is right"
atelier note seat-picker/inspiration "nothing here feels calm enough"
```

**Record an approval only when the person stated it.** A site they offered as one they like
counts. Your own view of it does not, nor does silence, nor a remark such as *3 is interesting*:
that is a note. If you cannot tell, ask.

## Design from what they approved

`atelier inspiration read <study>` prints the set, and `atelier brief` includes it.

- **Approved:** design from these. Open the pictures again, at the part the line or a pin names.
- **Not approved:** leave it out of the design, and conclude nothing. They may not have reached
  it. Never tell them, or a subagent, that they disliked it.
- **Notes:** act on every one, on an approved reference or not. *The legend is right* on an
  unapproved one is an instruction about legends, not an approval of the rest.

If nothing is approved, ask whether to look further or go on without. Do not pick for them. If they
say they left notes and none are printed, ask whether they clicked Write.

**Take the reason, not the page.** For each approved reference, say in a sentence what it does and
why that works, then solve this screen's own problem with it, using this product's content and
tokens. Do not reproduce its layout, wording, pictures, brand colours or marks. If someone who
knows the site would recognise it in your design, you copied it. A direction is still a position
on the round's axis, so it may draw on several references, and *the one like 5* is not a claim.

Then go on to part two, saying which references each direction draws on. Keep that record with
the set, `atelier note <study>/inspiration "Split Rail takes the fixed price from 2"`, and out of
`meta` and the round's notes: an exported round shows those, and is meant to show nothing of the
set. A subagent writing a design needs the pictures' paths, what to take from each, and the rule
against copying in its prompt.

The set serves every round, so a later one can add to it. The archive stores all of it with the
study, captured pages included: say so when you ask about confirming a remote.
