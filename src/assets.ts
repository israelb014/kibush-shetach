// Cut-out art from design/assets (bundled by Vite).
import drone_basic from '../design/assets/drone_basic.png';
import drone_fast from '../design/assets/drone_fast.png';
import drone_armored from '../design/assets/drone_armored.png';
import drone_gold from '../design/assets/drone_gold.png';
import drone_neon from '../design/assets/drone_neon.png';
import drone_ufo from '../design/assets/drone_ufo.png';
import ball_lab from '../design/assets/ball_lab_blue.png';
import ball_fire from '../design/assets/ball_fire_orange.png';
import ball_space from '../design/assets/ball_space_purple.png';
import enemy_crawler from '../design/assets/enemy_crawler.png';
import obstacle from '../design/assets/obstacle_wall_block.png';
import pu_shield from '../design/assets/powerup_shield.png';
import pu_slow from '../design/assets/powerup_slow_time.png';
import pu_life from '../design/assets/powerup_extra_life.png';
import pu_speed from '../design/assets/powerup_speed.png';
import icon_coin from '../design/assets/icon_coin.png';
import icon_controls from '../design/assets/icon_controls.png';
import icon_garage from '../design/assets/icon_garage.png';
import icon_heart from '../design/assets/icon_heart.png';
import icon_map from '../design/assets/icon_map.png';
import icon_pause from '../design/assets/icon_pause.png';
import icon_play from '../design/assets/icon_play.png';
import icon_settings from '../design/assets/icon_settings.png';
import icon_trophy from '../design/assets/icon_trophy.png';
import surf_lab from '../design/assets/surface_captured_lab.png';
import surf_space from '../design/assets/surface_captured_space.png';
import surf_fire from '../design/assets/surface_captured_fire.png';
import surf_un from '../design/assets/surface_uncaptured.png';
import trail_neon from '../design/assets/trail_neon.png';

export const A = {
  drone: { basic: drone_basic, fast: drone_fast, armored: drone_armored, gold: drone_gold, neon: drone_neon, ufo: drone_ufo },
  ball: { lab: ball_lab, fire: ball_fire, space: ball_space },
  crawler: enemy_crawler, obstacle,
  power: { shield: pu_shield, slow: pu_slow, life: pu_life, speed: pu_speed },
  icon: { coin: icon_coin, controls: icon_controls, garage: icon_garage, heart: icon_heart, map: icon_map, pause: icon_pause, play: icon_play, settings: icon_settings, trophy: icon_trophy },
  surface: { lab: surf_lab, space: surf_space, fire: surf_fire, uncaptured: surf_un },
  trail: trail_neon,
};
