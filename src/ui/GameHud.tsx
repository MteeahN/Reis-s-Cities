import { useEffect, type CSSProperties } from 'react';
import { useGameStore } from '../store/gameStore';
import { saveCity } from '../store/saveManager';
import { AchievementsPanel } from './panels/AchievementsPanel';
import { FeedPanel } from './panels/FeedPanel';
import { AdvisorsPanel } from './panels/AdvisorsPanel';
import { PetitionCard } from './panels/PetitionCard';
import { WalkHud } from './hud/WalkHud';
import { FollowHud } from './hud/FollowHud';
import { DismissedScreen } from './hud/DismissedScreen';
import { StatsPanel } from './panels/StatsPanel';
import { DemandMeter } from './hud/DemandMeter';
import { LayerLegend } from './hud/LayerLegend';
import { TopBar } from './hud/TopBar';
import { Tutorial } from './hud/Tutorial';
import { NewsTicker } from './hud/NewsTicker';
import { PhotoBar } from './hud/WalkHud';
import { ChallengeHud, ChallengeResult } from './hud/ChallengeHud';
import { StoryDialog, StoryHud } from './hud/StoryHud';
import { HelpOverlay } from './menus/HelpOverlay';
import { SettingsMenu } from './menus/SettingsMenu';
import { Toasts } from './notifications/Toasts';
import { InspectorPanel } from './panels/InspectorPanel';
import { LeftPanel } from './panels/LeftPanel';
import { Minimap } from './panels/Minimap';
import { Toolbar } from './toolbar/Toolbar';

/** HUD overlay. The root ignores pointer events so the 3D view stays interactive. */
export function GameHud() {
  const uiScale = useGameStore((s) => s.settings.gameplay.uiScale);
  const walking = useGameStore((s) => s.walking);
  const photo = useGameStore((s) => !!s.photo);
  // Ctrl+S saves the city (instead of the browser's "save page").
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
        e.preventDefault();
        if (!e.repeat) void saveCity('manual');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className={`hud ${walking ? 'walking' : ''} ${photo ? 'photo' : ''}`} data-testid="hud" style={uiScale === 1 ? undefined : ({ zoom: uiScale, width: `${100 / uiScale}vw`, height: `${100 / uiScale}vh`, inset: 'auto', top: 0, left: 0 } as CSSProperties)}>
      <TopBar />
      <SettingsMenu />
      <StatsPanel />
      <AchievementsPanel />
      <FeedPanel />
      <AdvisorsPanel />
      <PetitionCard />
      <WalkHud />
      <PhotoBar />
      <FollowHud />
      <DismissedScreen />
      <Toasts />
      <NewsTicker />
      <LayerLegend />
      <div className="hud-left">
        <LeftPanel />
      </div>
      <ChallengeResult />
      <StoryDialog />
      <div className="hud-right">
        <ChallengeHud />
        <StoryHud />
        <Tutorial />
        <InspectorPanel />
      </div>
      <Minimap />
      <DemandMeter />
      <Toolbar />
      <HelpOverlay />
    </div>
  );
}
