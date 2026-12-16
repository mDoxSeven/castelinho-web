WITH catalog_products AS (
  SELECT product.key AS position, product.value AS product
  FROM configuration, json_each(configuration.value, '$.products') AS product
  WHERE configuration.key = 'catalog'
), beers AS (
  SELECT position FROM catalog_products
  WHERE lower(trim(product ->> '$.category')) IN ('cerveja', 'cervejas')
     OR lower(trim(product ->> '$.name')) IN (
       'skol 300 ml', 'original 300 ml', 'heineken 330 ml',
       'budweiser 330 ml', 'império ultra 275 ml', 'cerveja zero álcool'
     )
)
UPDATE configuration
SET value = json_set(value, '$.products', (
  SELECT json_group_array(json(product) ORDER BY position)
  FROM catalog_products
  WHERE position NOT IN (SELECT position FROM beers)
))
WHERE key = 'catalog' AND EXISTS (SELECT 1 FROM beers);
