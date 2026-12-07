-- Gorilla Squad: creators can upload a screenshot as proof of a delivery (a story, a post, a group share).
-- A proof is an image kept private: only its owner, an admin and the seller it was delivered to can see it, like a creator video.
ALTER TABLE media ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1));
