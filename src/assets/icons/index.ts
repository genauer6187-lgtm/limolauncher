import grass from "./grass.png";
import stone from "./stone.png";
import sword from "./sword.png";
import pickaxe from "./pickaxe.png";
import creeper from "./creeper.png";
import crafting from "./crafting.png";
import furnace from "./furnace.png";
import orb from "./orb.png";
import home from "./home.png";
import gamepad from "./gamepad.png";
import gear from "./gear.png";
import download from "./download.png";
import user from "./user.png";
import puzzle from "./puzzle.png";
import glow from "./glow.png";
import chest from "./chest.png";

/** Einzelicons, aus dem mitgelieferten 4×4-Sprite-Atlas zugeschnitten. */
export const icons = { grass, stone, sword, pickaxe, creeper, crafting, furnace, orb, home, gamepad, gear, download, user, puzzle, glow, chest } as const;
export type IconName = keyof typeof icons;
