import React from "react";

/**
 * Política exibida no rodapé do fluxo de simulação.
 * O conteúdo deve ser revisado pelo controlador antes da publicação.
 */
export default function PrivacyPolicy() {
  return (
    <section className="cbj-privacy" id="politica-privacidade" aria-labelledby="cbj-privacy-title">
      <style>{`
        .cbj-privacy{width:min(900px,100%);margin:34px auto 12px;padding:clamp(20px,4vw,34px);background:#fff;border:1px solid #e5eaf1;border-radius:18px;color:#1d2939;font:14px/1.75 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;text-align:left;box-shadow:0 10px 28px rgba(16,43,89,.06)}
        .cbj-privacy .privacy-kicker{color:#9b7400;font-size:10px;letter-spacing:1.6px;font-weight:900}
        .cbj-privacy h2#cbj-privacy-title{color:#102b59;font-size:clamp(25px,4vw,34px);line-height:1.2;margin:8px 0}
        .cbj-privacy .privacy-updated{color:#667085;font-size:11px;margin-bottom:22px}
        .cbj-privacy h3{color:#102b59;font-size:16px;line-height:1.35;margin:25px 0 7px}
        .cbj-privacy p{margin:7px 0 12px}
        .cbj-privacy ul{padding-left:21px;margin:8px 0 14px}
        .cbj-privacy li{padding:2px 0}
        .cbj-privacy .privacy-notice{background:#fff9e7;border-left:4px solid #f5c542;padding:12px 15px;border-radius:8px;margin:17px 0;color:#51421a;font-size:12px}
        .cbj-privacy .privacy-placeholder{background:#fff1c2;padding:1px 5px;border-radius:4px;font-weight:800}
        .cbj-privacy a{color:#205a9d}
        @media(max-width:600px){.cbj-privacy{padding:20px 16px;border-radius:14px;margin-top:25px}.cbj-privacy h3{font-size:15px}}
      `}</style>

      <div className="privacy-kicker">TRANSPARÊNCIA E PROTEÇÃO DE DADOS</div>
      <h2 id="cbj-privacy-title">Política de Privacidade</h2>
      <div className="privacy-updated">Última atualização: 18 de dezembro de 2026</div>

      <p>Esta Política de Privacidade explica como a <strong>Casa da Laje - Consórcios</strong> (“nós”) coleta, utiliza, armazena e protege dados pessoais de pessoas que acessam o sistema, iniciam uma simulação ou enviam uma solicitação por meio da plataforma digital.</p>
      <div className="privacy-notice"><strong>Importante:</strong> o envio de uma solicitação nesta plataforma não representa aprovação de crédito, contemplação, contratação de consórcio ou garantia de financiamento. A equipe poderá entrar em contato para dar continuidade ao atendimento. O prazo informado pelo sistema para retorno é de até 48 horas após o envio.</div>

      <h3>1. Quem é responsável pelos dados?</h3>
      <p>O controlador dos dados pessoais é a pessoa física ou jurídica responsável pela operação da Casa da Laje - Consórcios. Para completar a identificação legal antes da publicação desta política, devem ser informados:</p>
      <ul>
        <li>Razão social/nome empresarial: <span className="privacy-placeholder">PREENCHER</span>;</li>
        <li>CNPJ/CPF: <span className="privacy-placeholder">PREENCHER</span>;</li>
        <li>Endereço: <span className="privacy-placeholder">PREENCHER</span>;</li>
        <li>E-mail de privacidade/atendimento: <span className="privacy-placeholder">PREENCHER</span>.</li>
      </ul>
    

      <h3>2. Quais dados coletamos?</h3>
      <p>De acordo com as etapas utilizadas no sistema, podemos tratar:</p>
      <ul>
        <li><strong>Identificação e contato:</strong> nome completo e número de telefone com DDD;</li>
        <li><strong>Dados da solicitação:</strong> modalidade selecionada (casa financiada ou casa por consórcio), padrão escolhido (básica, padrão ou alto padrão), data de envio e situação do atendimento;</li>
        <li><strong>Documentos enviados:</strong> imagens ou arquivos de RG/CNH, CPF, comprovante de residência e comprovante de renda, conforme os documentos solicitados no formulário;</li>
        <li><strong>Consentimento e registros:</strong> informação de aceite desta política e sua versão, além de registros técnicos e administrativos necessários à segurança, funcionamento e auditoria do sistema.</li>
      </ul>
      <p>Não envie documentos ou informações de terceiros sem autorização e não inclua dados que não sejam solicitados pelo formulário.</p>

      <h3>3. Para quais finalidades usamos os dados?</h3>
      <ul>
        <li>Identificar você e registrar sua solicitação;</li>
        <li>Entender a modalidade e o padrão de imóvel indicados;</li>
        <li>Receber, organizar e permitir a conferência dos documentos enviados;</li>
        <li>Entrar em contato para esclarecer informações e dar continuidade ao atendimento;</li>
        <li>Atualizar o andamento da solicitação e manter histórico operacional;</li>
        <li>Proteger a plataforma, prevenir fraudes, investigar incidentes e cumprir obrigações legais ou regulatórias aplicáveis.</li>
      </ul>
      <p>Os dados não devem ser utilizados para finalidades incompatíveis com aquelas informadas nesta política. Caso surja uma nova finalidade que exija informação ou consentimento adicional, o titular será comunicado quando necessário.</p>

      <h3>4. Qual é a base legal do tratamento?</h3>
      <p>O tratamento poderá ocorrer, conforme a finalidade e a operação concreta, para procedimentos preliminares relacionados a uma solicitação do titular, execução de contrato quando houver contratação, cumprimento de obrigação legal ou regulatória, exercício regular de direitos, legítimo interesse devidamente avaliado e, quando aplicável, consentimento. O controlador deverá identificar e documentar a base legal adequada para cada atividade, especialmente para o tratamento de documentos pessoais.</p>

      <h3>5. Como os documentos são armazenados e protegidos?</h3>
      <p>Os documentos enviados pelo formulário são direcionados ao armazenamento privado em nuvem configurado para a plataforma (Cloudflare R2, compatível com S3). O acesso aos arquivos é destinado às pessoas autorizadas que precisam deles para realizar as atividades administrativas relacionadas à solicitação. O sistema utiliza recursos técnicos de controle de acesso e autenticação na área administrativa.</p>
      <p>O envio pelo navegador pode utilizar endereços temporários de transferência. Esses endereços não devem ser compartilhados. Nenhum sistema é totalmente livre de riscos; adotamos medidas técnicas e administrativas proporcionais para reduzir acessos não autorizados, perda, alteração ou divulgação indevida.</p>

      <h3>6. Quem pode acessar ou receber os dados?</h3>
      <p>O acesso é limitado à equipe administrativa autorizada, de acordo com suas permissões e responsabilidades. Para operar a plataforma, dados podem ser processados por fornecedores de infraestrutura e hospedagem utilizados no serviço, incluindo:</p>
      <ul>
        <li><strong>Vercel:</strong> hospedagem/entrega da interface web;</li>
        <li><strong>Railway:</strong> hospedagem dos serviços de backend e banco de dados;</li>
        <li><strong>Cloudflare R2:</strong> armazenamento privado dos documentos enviados.</li>
      </ul>
      <p>Esses fornecedores podem tratar dados em nome do controlador para prestar seus serviços. O compartilhamento deve se limitar ao necessário, observando contratos, medidas de segurança e a legislação aplicável. Os dados também poderão ser compartilhados quando houver obrigação legal, ordem de autoridade competente ou necessidade de exercício regular de direitos.</p>

      <h3>7. Transferência internacional</h3>
      <p>Alguns fornecedores de tecnologia podem armazenar ou processar dados em infraestrutura localizada fora do Brasil. Quando houver transferência internacional, o controlador deverá observar os requisitos da LGPD e da regulamentação da ANPD, adotando mecanismo válido e informando o titular quando exigido.</p>

      <h3>8. Por quanto tempo guardamos os dados?</h3>
      <p>Os dados e documentos serão mantidos pelo período necessário para atender às finalidades da solicitação, administrar o relacionamento, cumprir obrigações legais ou regulatórias e resguardar direitos. Os prazos concretos de retenção devem ser definidos pelo controlador conforme os tipos de dados e as obrigações aplicáveis. Após o término da necessidade, os dados serão eliminados ou anonimizados, ressalvadas as hipóteses legais de conservação.</p>
      <p>Esta plataforma não informa, nesta política, um prazo fixo de exclusão automática. Para conhecer o prazo aplicável a uma solicitação específica, utilize o canal de privacidade indicado na seção 1.</p>

      <h3>9. Quais são os seus direitos?</h3>
      <p>Nos termos da LGPD, você pode solicitar, observadas as condições legais:</p>
      <ul>
        <li>Confirmação da existência de tratamento e acesso aos dados;</li>
        <li>Correção de dados incompletos, inexatos ou desatualizados;</li>
        <li>Anonimização, bloqueio ou eliminação de dados desnecessários, excessivos ou tratados em desconformidade;</li>
        <li>Portabilidade, quando aplicável e regulamentada;</li>
        <li>Eliminação dos dados tratados com consentimento, ressalvadas as hipóteses legais de conservação;</li>
        <li>Informações sobre compartilhamento e sobre a possibilidade de não fornecer consentimento, quando essa for a base legal;</li>
        <li>Revogação do consentimento, quando o tratamento se basear nele;</li>
        <li>Revisão de decisões tomadas unicamente com base em tratamento automatizado, quando aplicável.</li>
      </ul>
      <p>Para exercer seus direitos, entre em contato pelo canal de privacidade informado na seção 1. Poderemos solicitar informações razoáveis para confirmar sua identidade e proteger seus dados. Alguns pedidos podem ser limitados por obrigações legais ou outras bases legítimas de conservação.</p>

      <h3>10. Crianças e adolescentes</h3>
      <p>A plataforma não é direcionada a crianças. Caso uma solicitação envolva dados pessoais de criança ou adolescente, o tratamento deverá observar as regras específicas da LGPD e o melhor interesse do titular, incluindo as autorizações exigidas quando aplicáveis.</p>

      <h3>11. Cookies e tecnologias semelhantes</h3>
      <p>A interface pode utilizar recursos técnicos necessários para seu funcionamento, segurança e navegação. Esta política não afirma a utilização de cookies publicitários ou ferramentas de rastreamento. Se forem adicionadas ferramentas de análise, publicidade ou cookies não essenciais, as informações e mecanismos de escolha correspondentes deverão ser atualizados antes de sua ativação.</p>

      <h3>12. Alterações nesta política</h3>
      <p>Esta política poderá ser atualizada para refletir mudanças no sistema, nos fornecedores, nas operações de tratamento ou na legislação. A versão vigente ficará disponível nesta página, com a data da última atualização. Alterações relevantes serão comunicadas pelos meios adequados.</p>

      <h3>13. Contato e reclamações</h3>
      <p>Para dúvidas, solicitações relacionadas aos seus dados pessoais ou exercício de direitos, utilize o e-mail de privacidade que deverá ser preenchido na seção 1. Você também pode apresentar petição à Autoridade Nacional de Proteção de Dados (ANPD), conforme os procedimentos aplicáveis.</p>
      <div className="privacy-notice">Ao marcar a opção de aceite no formulário, você confirma que teve acesso a esta Política de Privacidade. O aceite não substitui a necessidade de uma base legal adequada para cada tratamento nem representa autorização genérica para qualquer uso dos seus dados.</div>
    </section>
  );
}
