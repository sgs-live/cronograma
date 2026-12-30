interface HomeHeaderProps {
  title: string
}

/**
 * Cabeçalho da grade: apenas o título da vista.
 *
 * A busca, o atalho de nova composição e o contador saíram: a criação mora no
 * rail e a contagem de itens não informa nada que a grade não mostre.
 */
export function HomeHeader({ title }: HomeHeaderProps) {
  return (
    <>
      <div className="bm-head">
        <h1 className="bm-title">{title}</h1>
      </div>
      <div className="bm-divider" />
    </>
  )
}
