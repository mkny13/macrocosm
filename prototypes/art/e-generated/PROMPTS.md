# Prototype E: generated images

This folder holds images made with an image-generation model outside this repository. Nothing in this
session could generate them, so the folder is a ready slot: drop PNGs in, open
`../d-blender/index.html?art=e`, and they replace D's renders one by one (any sprite missing here falls
back to D's, so a partial set still shows a whole camp).

## Files

`spring/<name>.png` (later `autumn/`, `winter/`), transparent background, one object per image, the
object's ground contact at the bottom centre (about 85% of the way down). Names match D's sprites:
`hut0` `hut1` `hut2` `hearth` `baskets_full` `baskets_empty` `rack` `spears` `reeds` `tree0` `tree1`
`tree2` `rock0` `rock1` `person0` `person1` `person2` `person_spear` `person_carry`, plus optionally
`terrain.png` (2000 x 1240, no objects). On-screen widths come from `sizes.json`, so image resolution
does not matter.

## Keeping a set consistent (the hard part)

1. **Start from D, not from text.** Use each D render (`../d-blender/out/spring/<name>.png`) as the
   image input (image-to-image or a depth/structure control). The model then repaints D's shapes, angle,
   light and scale in a richer hand, and every sprite shares the same camera. Text-only prompts drift.
2. **One style block, pasted into every prompt, never edited per image.**
3. **Same seed and settings across the set** where the tool allows it.
4. **Generate in batches per category** (all huts, then all people) and reject outliers rather than
   re-prompting one image to death.

## Style block (paste first, every time)

> Isometric game sprite, viewed from above at 30 degrees, camera facing north-east, orthographic, no
> perspective. Painterly hand-made look, like a late-1990s strategy game's pre-rendered art, warm natural
> palette, soft sunlight from the upper left, short soft shadow to the lower right. Single object,
> centred, full object visible, transparent background, no text, no border, no ground beyond the
> object's own shadow.

## Subject lines (append one)

- `hut*`: A round Natufian hut, 12,000 years ago, Levant: low dome of brush and reed thatch over a ring
  of fieldstones, a dark low doorway facing the viewer, a few sticks poking from the crown.
- `hearth`: An open hearth: ring of grey limestone stones, crossed logs, small bright fire.
- `baskets_full` / `baskets_empty`: Four woven grass baskets, three heaped with wild grain / all empty.
- `rack`: A drying rack: two forked poles and a crossbar with two animal hides hanging.
- `spears`: Five wooden spears with flint points leaning together in a cone.
- `reeds`: A dense clump of tall cane and reeds with a few seed heads.
- `tree*`: A Mediterranean oak or terebinth, broad rounded crown, short twisted trunk.
- `rock*`: A pale limestone boulder half sunk in the ground.
- `person*`: A Stone Age person in a plain hide tunic, dark hair, standing, tiny at game scale (keep the
  silhouette simple and readable). `person_spear`: holding a spear upright. `person_carry`: carrying a
  basket on the head.
- `terrain`: Top-down isometric ground of a Levant hill valley in spring: grass, scrub, pale stones, a
  trampled dirt clearing in the middle, a river along the lower left, a small spring pool on the left.
  No huts, no people.

## What this needs from Mike

An image tool or account (any model with image-to-image or structure control and transparent output),
and a check of its licence terms for use in a commercial game. With an API key saved on this
environment, an agent can run the whole set (about 20 images per season) from these prompts.
