-- Joulupukki-kortti Nyt-näkymässä, kytketään päälle ja pois Asetuksista.
-- Olemassa oleva asetusrivi saa oletusarvon true.
ALTER TABLE settings ADD COLUMN santa_card_enabled BOOLEAN NOT NULL DEFAULT true;
