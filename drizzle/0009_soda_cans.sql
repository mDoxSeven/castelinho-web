-- Só expande a antiga lata genérica. Preserva preços, disponibilidade e outras edições da loja.
WITH products AS (
  SELECT item.key AS position, item.value AS product
  FROM configuration AS c, json_each(c.value, '$.products') AS item
  WHERE c.key = 'catalog'
), original AS (
  SELECT * FROM products
  WHERE product ->> '$.id' = 'bebida-0'
    AND lower(trim(product ->> '$.name')) IN ('refrigerantes em lata', 'refrigerante em lata')
), cans(n, id, name) AS (
  VALUES
    (0, 'bebida-0', 'Guaraná Antarctica lata 350 ml'),
    (1, 'lata-coca-cola', 'Coca-Cola lata 350 ml'),
    (2, 'lata-coca-cola-zero', 'Coca-Cola Zero lata 350 ml'),
    (3, 'lata-fanta-laranja', 'Fanta Laranja lata 350 ml'),
    (4, 'lata-fanta-uva', 'Fanta Uva lata 350 ml')
), expanded AS (
  SELECT position, 0 AS n, product FROM products WHERE position NOT IN (SELECT position FROM original)
  UNION ALL
  SELECT position, cans.n, json_set(product, '$.id', cans.id, '$.name', cans.name)
  FROM original CROSS JOIN cans
  WHERE NOT EXISTS (
    SELECT 1 FROM products AS p WHERE p.position <> original.position
      AND (p.product ->> '$.id' = cans.id OR lower(p.product ->> '$.name') = lower(cans.name))
  )
)
UPDATE configuration
SET value = json_set(value, '$.products', (
  SELECT json_group_array(json(product) ORDER BY position, n) FROM expanded
))
WHERE key = 'catalog' AND EXISTS (SELECT 1 FROM original)
  AND EXISTS (SELECT 1 FROM expanded WHERE product ->> '$.id' = 'bebida-0')
  AND (SELECT COUNT(*) FROM expanded) <= 400;
