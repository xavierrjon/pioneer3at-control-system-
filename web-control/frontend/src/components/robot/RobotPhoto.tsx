import robotPhoto from '../../../assets/pioneer-3at.png';

interface Props {
  className?: string;
}

/**
 * Foto oficial do Pioneer 3-AT presente no repositório do projeto.
 * A proporção original (1080×575) é preservada pelo CSS com object-fit: contain.
 */
export function RobotPhoto({ className }: Props) {
  return (
    <img
      src={robotPhoto}
      className={className ? `robot-art ${className}` : 'robot-art'}
      alt="Pioneer 3-AT, robô terrestre de quatro rodas com chassi vermelho"
      width={1080}
      height={575}
      draggable={false}
      decoding="async"
    />
  );
}
