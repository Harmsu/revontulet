// Joulupukki-välilehti (#/joulupukki). Näkyy vain, kun santa_card_enabled on päällä.
import { useTick } from '../hooks.js';
import SantaCard from '../components/SantaCard.jsx';

export default function Santa({ now }) {
  const tick = useTick(30000);
  return (
    <div className="container">
      <div className="topbar"><h1>Joulupukki</h1></div>
      <SantaCard assessment={now.data?.assessment} tick={tick} />
    </div>
  );
}
