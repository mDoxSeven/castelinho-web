-- Em algumas versões do SQLite, o resultado da subconsulta de 0009
-- foi gravado como texto JSON. Recupere apenas listas válidas.
UPDATE configuration
SET value=json_set(value,'$.products',json(json_extract(value,'$.products')))
WHERE key='catalog' AND json_type(value,'$.products')='text'
  AND CASE WHEN json_valid(json_extract(value,'$.products'))
           THEN json_type(json_extract(value,'$.products'))='array' ELSE 0 END;
