import './styles.css';
import { routeFor } from './nav';

// The Review Room never loads the game, its audio or the Flagsmith SDK, and the game never loads the Review Room.
if (routeFor(window.location.pathname) === 'umpire') {
  void import('./umpire/room').then((room) => room.mount(document.querySelector<HTMLDivElement>('#app')!));
} else {
  void import('./play');
}
