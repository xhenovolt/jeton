-- Removes the contracts that were being written, the starting texts, the saved signatures and the scans.
-- Contracts that were finished stay under Documents, Generated Documents.
DROP TABLE IF EXISTS worker_contract_scans;
DROP TABLE IF EXISTS worker_contracts;
DROP TABLE IF EXISTS worker_contract_texts;
DROP TABLE IF EXISTS worker_contract_signatures;
DELETE FROM permissions WHERE module = 'contracts';
